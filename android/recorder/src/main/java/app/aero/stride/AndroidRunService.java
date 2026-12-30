package app.aero.stride;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.hardware.*;
import android.location.*;
import android.media.*;
import android.os.*;
import java.io.IOException;
import java.util.UUID;

/** Started explicitly from a visible host after permission and workout confirmation.
 * The host can bind and read the latest immutable status without driving the clock. */
public final class AndroidRunService extends Service implements LocationListener, SensorEventListener {
    public static final String NEW="app.aero.stride.NEW", RECOVER="app.aero.stride.RECOVER";
    private static final String CHANNEL="stride_active";
    private static final int NOTIFICATION=101;
    private final HandlerThread thread=new HandlerThread("stride-recording");
    private Handler worker;
    private LocationManager locations;
    private SensorManager sensors;
    private AndroidBelt belt;
    private RunLog run;
    private PowerManager.WakeLock wake;
    private Movement motion;
    private Movement.Fix fix;
    private HeartRate heart;
    private long awakeUntil,last,fixTime=-1,heartTime;
    private int steps;
    private volatile UUID session;
    private ToneGenerator tone;
    private volatile RunLog.Status latest;
    private volatile String problem;
    public record Telemetry(RunLog.Status status,java.util.List<RunLog.Point> points,int pointCount,
        java.util.List<RunLog.Lap> laps,boolean uncertainLap,Double accuracy,Integer cadence) {}
    private java.util.List<RunLog.Point> savedPoints=java.util.Collections.emptyList();
    private java.util.List<RunLog.Lap> savedLaps=java.util.Collections.emptyList();
    private boolean lastUncertain;
    private Double accuracyM;
    private final java.util.ArrayDeque<Long> footfalls=new java.util.ArrayDeque<>();
    private Integer stepRate(long now) {
        if(footfalls.size()<5 || now-footfalls.peekLast()>3000) return null;
        long delta=footfalls.peekLast()-footfalls.peekFirst();
        return delta>0?(int)Math.round(60000.0*(footfalls.size()-1)/delta):null;
    }
    public final class Local extends Binder {
        public RunLog.Status snapshot() {return latest;}
        public void telemetry(UUID id,int offset,java.util.function.Consumer<Telemetry> receive) {
            worker.post(()->{
                if(latest==null || !id.equals(latest.session())) {receive.accept(null);return;}
                var route=run!=null?run.route():savedPoints;
                int start=Math.min(route.size(),Math.max(0,offset));
                long now=SystemClock.elapsedRealtime();
                var accuracy=latest.paused()||now-fixTime>3500?null:accuracyM;
                receive.accept(new Telemetry(latest,route.subList(start,Math.min(route.size(),start+512)),
                    route.size(),run!=null?run.laps():savedLaps,run!=null?run.uncertainLap():lastUncertain,accuracy,stepRate(now)));
            });
        }
        public String issue() {return problem;}
        public void action(UUID id,String command) {worker.post(()->control(id,command));}
    }
    @Override public IBinder onBind(Intent intent) {return new Local();}
    @Override public void onCreate() {
        super.onCreate(); thread.start(); worker=new Handler(thread.getLooper());
        locations=getSystemService(LocationManager.class);
        sensors=getSystemService(SensorManager.class);
        getSystemService(NotificationManager.class).createNotificationChannel(
            new NotificationChannel(CHANNEL,"AeroStride runs",NotificationManager.IMPORTANCE_LOW));
    }
    private boolean allowed(String p) {return checkSelfPermission(p)==PackageManager.PERMISSION_GRANTED;}
    @Override public int onStartCommand(Intent intent,int flags,int startId) {
        if(intent==null) {stopSelf();return START_NOT_STICKY;}
        String action=intent.getAction();
        UUID id;
        try {id=UUID.fromString(intent.getStringExtra("session"));}
        catch(RuntimeException invalid) {if(session==null) stopSelf(); return START_NOT_STICKY;}
        if(session!=null) {
            worker.post(()->control(id,action));
            return START_NOT_STICKY;
        }
        if(!(NEW.equals(action)||RECOVER.equals(action)) || !allowed(Manifest.permission.ACCESS_FINE_LOCATION)) {
            problem="Precise location permission is required for outdoor mode"; stopSelf();return START_NOT_STICKY;
        }
        savedPoints=java.util.Collections.emptyList();savedLaps=java.util.Collections.emptyList();
        lastUncertain=false;accuracyM=null;
        problem=null; latest=null; fixTime=-1; heartTime=0;
        session=id;
        boolean useBelt=intent.hasExtra("belt") && (Build.VERSION.SDK_INT<31 || allowed(Manifest.permission.BLUETOOTH_CONNECT));
        try {
            if(Build.VERSION.SDK_INT>=29) {
                int types=ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION;
                if(useBelt) types|=ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE;
                startForeground(NOTIFICATION,notice(false),types);
            } else startForeground(NOTIFICATION,notice(false));
        } catch(RuntimeException denied) {session=null;problem="Cannot start recording in background";stopSelf();return START_NOT_STICKY;}
        worker.post(()->open(intent,useBelt));
        return START_NOT_STICKY;
    }
    private void open(Intent i,boolean useBelt) {
        try {
            UUID owner=UUID.fromString(i.getStringExtra("owner"));
            motion=new Movement(false,i.getDoubleExtra("stepMetres",0));
            var root=getNoBackupFilesDir().toPath();
            last=SystemClock.elapsedRealtime();
            run=NEW.equals(i.getAction())?RunLog.create(root,owner,session,new Workout(i.getStringExtra("wire")),last)
                :RunLog.recover(root,owner,session);
            latest=run.status();
            if(latest.stopped()){finish();return;}
            try {tone=new ToneGenerator(AudioManager.STREAM_MUSIC,50);} catch(RuntimeException unavailable) {problem="Audio unavailable";}
            wake=getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"AeroStride:session");
            if(useBelt) {
                try {belt=new AndroidBelt(this,worker,i.getStringExtra("belt"),h->{
                    if(run!=null && !latest.paused()){heart=h;heartTime=SystemClock.elapsedRealtime();}
                });} catch(RuntimeException unavailable) {problem="HR unavailable";}
            }
            if(!latest.paused()) activate();
            publish();
        } catch(IOException|RuntimeException ex) {fail();}
    }
    private void activate() {
        wake.setReferenceCounted(false);
        renewWake();
        try {locations.requestLocationUpdates(LocationManager.GPS_PROVIDER,750,0,this,thread.getLooper());}
        catch(RuntimeException unavailable) {problem="GPS unavailable. Use manual lap.";}
        if(Build.VERSION.SDK_INT<29 || allowed(Manifest.permission.ACTIVITY_RECOGNITION)) {
            Sensor step=sensors.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR);
            if(step!=null) sensors.registerListener(this,step,SensorManager.SENSOR_DELAY_NORMAL,worker);
        }
        worker.postDelayed(tick,1000);
    }
    private void renewWake() {
        if(!wake.isHeld() || SystemClock.elapsedRealtime()>=awakeUntil) {
            wake.acquire(60000);
            awakeUntil=SystemClock.elapsedRealtime()+30000;
        }
    }
    private void deactivate() {
        worker.removeCallbacks(tick);
        try {locations.removeUpdates(this);} catch(SecurityException ignored) {}
        sensors.unregisterListener(this);
        if(wake!=null && wake.isHeld()) wake.release();
        if(motion!=null) motion.reset();
        steps=0;fix=null;heart=null;footfalls.clear();accuracyM=null;
    }
    private final Runnable tick=new Runnable(){
        public void run(){
            if(run==null || latest.paused()) return;
            control(session,"sample");
            if(run!=null && !latest.paused()){
                renewWake();
                worker.postDelayed(this,1000);
            }
        }
    };
    private void control(UUID id,String action) {
        if(run==null || !session.equals(id) || action==null || !action.matches("sample|lap|mark|pause|resume|stop")) return;
        long now=SystemClock.elapsedRealtime();
        try {
            if(action.equals("resume")) {
                if(!latest.paused()) return;
                run.resume(now);last=now;latest=run.status();activate();publish();return;
            }
            if(latest.paused() && !action.equals("stop")) return;
            Movement.Segment segment=now>last && !latest.paused()?
                motion.sample(now-last,now-fixTime<=1800?fix:null,steps):null;
            var update=run.event(action,now,segment,now-heartTime<=2500?heart:null);
            latest=update.status();
            last=now;steps=0;fix=null;heart=null;
            for(var split:update.cues()) cue();
            if(latest.stopped()) finish();
            else if(latest.paused()) {deactivate();publish();}
            else if(!update.cues().isEmpty()) publish();
        } catch(IOException|RuntimeException ex) {fail();}
    }
    private void cue() {
        try {
            if(tone!=null) tone.startTone(ToneGenerator.TONE_PROP_BEEP,220);
            var vibrator=getSystemService(Vibrator.class);
            if(vibrator!=null) vibrator.vibrate(VibrationEffect.createOneShot(180,VibrationEffect.DEFAULT_AMPLITUDE));
        } catch(RuntimeException unavailable) {problem="Cue unavailable";}
    }
    private PendingIntent button(String command) {
        var i=new Intent(this,AndroidRunService.class).setAction(command)
            .setData(android.net.Uri.parse("aerostride://session/"+session)).putExtra("session",session.toString());
        return PendingIntent.getService(this,0,i,PendingIntent.FLAG_IMMUTABLE);
    }
    private Notification notice(boolean paused) {
        return new Notification.Builder(this,CHANNEL).setOngoing(true)
            .setContentIntent(PendingIntent.getActivity(this,0,getPackageManager().getLaunchIntentForPackage(getPackageName()),
                PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT))
            .setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle("AeroStride")
            .setContentText(paused?"Paused":"Recording run")
            .addAction(0,paused?"Resume":"Pause",button(paused?"resume":"pause"))
            .addAction(0,"Mark lap",button("mark")).build();
    }
    private void publish() {getSystemService(NotificationManager.class).notify(NOTIFICATION,notice(latest.paused()));}
    private void fail() {problem="Recording interrupted. Reopen the saved session.";finish();}
    private void finish() {
        deactivate();
        if(belt!=null) {belt.close();belt=null;}
        if(tone!=null){tone.release();tone=null;}
        if(run!=null) try {
            savedPoints=run.route();savedLaps=run.laps();lastUncertain=run.uncertainLap();
            run.close();} catch(IOException ignored) {}
        run=null;session=null;
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }
    @Override public void onLocationChanged(Location l) {
        long time=l.getElapsedRealtimeNanos()/1000000;
        if(run==null || latest.paused() || time<=fixTime || time<=last || !l.hasAccuracy()) return;
        fixTime=time;fix=new Movement.Fix(l.getLatitude(),l.getLongitude(),l.getAccuracy());
        accuracyM=fix.valid()?fix.accuracyM():null;
    }
    @Override public void onSensorChanged(SensorEvent e) {
        if(run==null || latest.paused()) return;
        long t=e.timestamp/1000000;
        if(t>last)steps++;
        if(!footfalls.isEmpty() && t<=footfalls.peekLast())return;
        while(!footfalls.isEmpty() && t-footfalls.peekFirst()>10000)footfalls.removeFirst();
        footfalls.addLast(t);
    }
    @Override public void onAccuracyChanged(Sensor s,int n) {}
    @Override public void onProviderEnabled(String name) {}
    @Override public void onProviderDisabled(String name) {fix=null;accuracyM=null;}
    @Override public void onStatusChanged(String name,int status,Bundle extras) {}
    @Override public void onDestroy() {
        worker.post(()->{if(run!=null) finish();thread.quitSafely();});
        super.onDestroy();
    }
}
