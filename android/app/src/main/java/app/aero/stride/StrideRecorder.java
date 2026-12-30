package app.aero.stride;

import android.Manifest;
import android.bluetooth.BluetoothManager;
import android.content.*;
import android.os.*;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.util.UUID;
import org.json.JSONObject;

@CapacitorPlugin(name="StrideRecorder", permissions={
    @Permission(alias="location",strings={Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION}),
    @Permission(alias="belt",strings={Manifest.permission.BLUETOOTH_CONNECT}),
    @Permission(alias="steps",strings={Manifest.permission.ACTIVITY_RECOGNITION}),
    @Permission(alias="alerts",strings={Manifest.permission.POST_NOTIFICATIONS})
})
public final class StrideRecorder extends Plugin {
    private volatile AndroidRunService.Local local;
    private boolean bound;
    private String owner;
    private final ServiceConnection link=new ServiceConnection() {
        public void onServiceConnected(ComponentName name,IBinder binder){local=(AndroidRunService.Local)binder;}
        public void onServiceDisconnected(ComponentName name){local=null;}
    };
    @Override public void load() {
        Context ctx=getContext();
        var prefs=ctx.getSharedPreferences("stride",Context.MODE_PRIVATE);
        owner=prefs.getString("runner",null);
        if(owner==null) {
            owner=UUID.randomUUID().toString();
            prefs.edit().putString("runner",owner).apply();
        }
        bound=ctx.bindService(new Intent(ctx,AndroidRunService.class),link,Context.BIND_AUTO_CREATE);
    }
    @Override protected void handleOnDestroy(){
        if(bound) getContext().unbindService(link);
        local=null;
    }
    @PluginMethod public void awake(PluginCall call) {
        boolean enabled=call.getBoolean("enabled",false);
        getActivity().runOnUiThread(()->{
            var window=getActivity().getWindow();
            if(enabled)window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }
    @PluginMethod public void belts(PluginCall call) {
        if(Build.VERSION.SDK_INT>=31 && getPermissionState("belt")!=PermissionState.GRANTED)
            requestPermissionForAlias("belt",call,"listDevices");
        else listDevices(call);
    }
    @PermissionCallback private void listDevices(PluginCall call) {
        try {
            var adapter=getContext().getSystemService(BluetoothManager.class).getAdapter();
            var devices=new JSArray();
            if(adapter!=null && adapter.isEnabled())
                for(var d:adapter.getBondedDevices())
                    devices.put(new JSObject().put("name",d.getName()).put("address",d.getAddress()));
            call.resolve(new JSObject().put("devices",devices));
        } catch(SecurityException denied){call.reject("Bluetooth permission required");}
    }
    @PluginMethod public void start(PluginCall call) {
        if(getPermissionState("location")!=PermissionState.GRANTED)
            requestPermissionForAlias("location",call,"locationReady");
        else locationReady(call);
    }
    @PermissionCallback private void locationReady(PluginCall call) {
        if(getPermissionState("location")!=PermissionState.GRANTED) {
            call.reject("Allow precise location to record outdoors.");return;
        }
        if(Build.VERSION.SDK_INT>=29 && getPermissionState("steps")==PermissionState.PROMPT)
            requestPermissionForAlias("steps",call,"motionReady");
        else motionReady(call);
    }
    @PermissionCallback private void motionReady(PluginCall call) {
        if(Build.VERSION.SDK_INT>=33 && getPermissionState("alerts")==PermissionState.PROMPT)
            requestPermissionForAlias("alerts",call,"launch");
        else launch(call);
    }
    @PermissionCallback private void launch(PluginCall call) {
        try {
            String id=UUID.fromString(call.getString("session")).toString();
            boolean recover=call.getBoolean("recover",false);
            var ctx=getContext();
            var intent=new Intent(ctx,AndroidRunService.class)
                .setAction(recover?AndroidRunService.RECOVER:AndroidRunService.NEW)
                .putExtra("session",id).putExtra("owner",owner);
            if(!recover) intent.putExtra("wire",new Workout(call.getString("wire")).wire);
            String belt=call.getString("belt");
            if(belt!=null && !belt.isEmpty())intent.putExtra("belt",belt);
            ctx.startForegroundService(intent);
            call.resolve();
        } catch(RuntimeException ex){call.reject("Could not open outdoor recording.");}
    }
    @PluginMethod public void command(PluginCall call) {
        String action=call.getString("action","");
        var service=local;
        if(service==null || !action.matches("lap|mark|pause|resume|stop")){call.reject("Recorder unavailable");return;}
        try {
            service.action(UUID.fromString(call.getString("session")),action);
            call.resolve();
        } catch(RuntimeException e){call.reject("Session unavailable");}
    }
    @PluginMethod public void read(PluginCall call) {
        var service=local;
        var out=new JSObject();
        if(service==null){call.resolve(out);return;}
        service.telemetry(UUID.fromString(call.getString("session")),call.getInt("offset",0),data->{
        var s=data==null?null:data.status();
        if(service.issue()!=null)out.put("issue",service.issue());
        if(s==null || !s.session().toString().equals(call.getString("session"))){call.resolve(out);return;}
        var f=s.frame();
        var frame=new JSObject().put("index",f.index()).put("activeMs",f.activeMs()).put("mm",f.mm())
            .put("remaining",f.remaining()).put("unit",f.unit()).put("done",f.done());
        out.put("status",new JSObject().put("session",s.session().toString()).put("frame",frame)
            .put("paused",s.paused()).put("stopped",s.stopped()).put("estimatedMm",s.estimatedMm())
            .put("unknownMs",s.unknownMs()).put("revision",s.revision())
            .put("heartBpm",s.heartBpm()==null?JSONObject.NULL:s.heartBpm()));
            var laps=new JSArray();
            for(var l:data.laps())laps.put(new JSObject().put("index",l.index()).put("activeMs",l.activeMs())
                .put("mm",l.mm()).put("manual",l.manual()).put("uncertain",l.uncertain())
                .put("bpm",l.bpm()==null?JSONObject.NULL:l.bpm()));
            out.put("laps",laps).put("pointCount",data.pointCount()).put("uncertainLap",data.uncertainLap())
                .put("accuracy",data.accuracy()==null?JSONObject.NULL:data.accuracy())
                .put("cadence",data.cadence()==null?JSONObject.NULL:data.cadence());
            var list=new JSArray();
            for(var p:data.points())list.put(new JSObject().put("lat",p.lat()).put("lon",p.lon()).put("gap",p.breakBefore()));
            call.resolve(out.put("points",list));
        });
    }
}
