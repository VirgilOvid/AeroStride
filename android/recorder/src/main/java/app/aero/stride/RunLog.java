package app.aero.stride;

import java.io.*;
import java.nio.file.*;
import java.nio.channels.FileLock;
import java.util.*;
import java.util.zip.CRC32;

/**
 * Private, per-owner replay journal. Session files are created once. Every record is
 * durable before the caller gets cues. A torn tail is discarded on recovery.
 * Keep in the host's no-backup directory and perform I/O on a serial worker.
 */
public final class RunLog implements AutoCloseable {
    public record Status(UUID session, Player.Frame frame, boolean paused, boolean stopped,
                         long unknownMs, long estimatedMm, Integer heartBpm, long revision) {}
    public record Update(Status status, List<Player.Split> cues) {}
    public record Point(long activeMs, double lat, double lon, boolean breakBefore) {}
    public record Lap(int index,long activeMs,long mm,boolean manual,boolean uncertain,Integer bpm) {}
    private final List<Lap> laps=new ArrayList<>();
    private boolean uncertainLap;
    private final UUID session;
    private final RandomAccessFile file;
    private final FileLock lock;
    private Player player;
    private final List<Point> track = new ArrayList<>();
    private final List<Player.Split> splits = new ArrayList<>();
    private boolean paused=true, stopped, breakNext=true;
    private long last=-1, revision, unknownMs, estimatedMm;
    private Integer hr;
    private long hrAt=-1;
    private static Path path(Path root, UUID owner, UUID session) {
        return root.resolve("aerostride-v1").resolve(owner.toString()).resolve(session+".run");
    }
    public static void delete(Path root, UUID owner, UUID session) throws IOException {
        Path p=path(root,owner,session);
        try (var channel=java.nio.channels.FileChannel.open(p,StandardOpenOption.WRITE);
             var lock=channel.tryLock()) {
            if (lock==null) throw new IOException("recording busy");
            Files.delete(p);
        }
    }
    public static RunLog create(Path root, UUID owner, UUID id, Workout workout, long now) throws IOException {
        if (now<0) throw new IllegalArgumentException("clock");
        Path p=path(root,owner,id);
        Files.createDirectories(p.getParent());
        Files.createFile(p);
        return new RunLog(p,owner,id,workout,now);
    }
    public static RunLog recover(Path root, UUID owner, UUID id) throws IOException {
        Path p=path(root,owner,id);
        if (!Files.isRegularFile(p)) throw new FileNotFoundException("unknown session");
        return new RunLog(p,owner,id,null,0);
    }
    private RunLog(Path path, UUID owner, UUID id, Workout plan, long now) throws IOException {
        session=id;
        file=new RandomAccessFile(path.toFile(),"rw");
        String header="AS1 "+owner+" "+id+" ";
        try {
            lock=file.getChannel().tryLock();
            if (lock==null) throw new IOException("already recording");
            if (plan!=null) {
                store(header+plan.wire);
                player=new Player(plan);
                resume(now);
            } else {
                String first=read();
                if (first==null || !first.startsWith(header)) throw new IOException("identity mismatch");
                player=new Player(new Workout(first.substring(header.length())));
                String row;
                while ((row=read())!=null) apply(row);
                // A reboot changes the clock origin. Never count unobserved time or replay cues.
                paused=true; last=-1; hr=null; breakNext=true;
            }
        } catch (RuntimeException | IOException ex) {
            file.close(); throw ex;
        }
    }
    private void store(String row) throws IOException {
        byte[] bytes=row.getBytes(java.nio.charset.StandardCharsets.US_ASCII);
        var crc=new CRC32(); crc.update(bytes);
        file.writeInt(bytes.length); file.write(bytes); file.writeInt((int)crc.getValue());
        file.getFD().sync();
    }
    private String read() throws IOException {
        long start=file.getFilePointer();
        if (start==file.length()) return null;
        try {
            int len=file.readInt();
            if (len<=0 || len>65536) throw new IOException("bad record length");
            byte[] data=new byte[len]; file.readFully(data);
            var crc=new CRC32(); crc.update(data);
            if (file.readInt()!=(int)crc.getValue()) throw new IOException("damaged record");
            return new String(data,java.nio.charset.StandardCharsets.US_ASCII);
        } catch (EOFException torn) {
            file.setLength(start); file.seek(start); return null;
        }
    }
    private Update append(String row) throws IOException {
        store(row);
        return apply(row);
    }
    private Update apply(String row) {
        String[] f=row.split(" ");
        revision++;
        if (f[0].equals("resume")) {
            paused=false; breakNext=true; last=Long.parseLong(f[1]); hr=null;
            return new Update(status(),Collections.emptyList());
        }
        long dt=Long.parseLong(f[1]), mm=Long.parseLong(f[2]);
        last+=dt;
        var before=player.frame();
        var changes=player.feed(dt,mm,f[0].equals("lap"));
        splits.addAll(changes);
        if (f[3].equals("unknown")) unknownMs+=player.frame().activeMs()-before.activeMs();
        if (f[3].equals("imu")) estimatedMm+=player.frame().mm()-before.mm();
        if (f.length>=7) {
            track.add(new Point(player.frame().activeMs(),Double.parseDouble(f[5]),Double.parseDouble(f[6]),breakNext));
            breakNext=false;
        } else if (dt>0) breakNext=true;
        if (!f[4].equals("-")) {
            hr=Integer.parseInt(f[4]); hrAt=last;
            if (hr==0) hr=null;
        }
        if(dt>0 && (f[3].equals("unknown") || f[3].equals("imu"))) uncertainLap=true;
        // A marker on an uninterrupted run records a split without advancing the workout.
        if(f[0].equals("mark") && changes.isEmpty() && player.frame().activeMs()>
            (laps.isEmpty()?0:laps.get(laps.size()-1).activeMs())) {
            var frame=player.frame();
            changes=Collections.singletonList(new Player.Split(frame.index(),frame.activeMs(),frame.mm(),true));
        }
        for(var split:changes) {
            laps.add(new Lap(split.index(),split.atMs(),split.atMm(),split.manual(),uncertainLap,
                last-hrAt<=5000?hr:null));
            uncertainLap=dt>0 && split.atMs()<player.frame().activeMs() && (f[3].equals("unknown") || f[3].equals("imu"));
        }
        stopped=f[0].equals("stop") || player.frame().done();
        paused=stopped || f[0].equals("pause");
        return new Update(status(),changes);
    }
    public Status status() {
        return new Status(session,player.frame(),paused,stopped,unknownMs,estimatedMm,
            paused || last-hrAt>5000 ? null : hr,revision);
    }
    public List<Lap> laps() {return Collections.unmodifiableList(laps);}
    public boolean uncertainLap(){return uncertainLap;}
    public List<Point> route() {return Collections.unmodifiableList(track);}
    public List<Player.Split> splits() {return Collections.unmodifiableList(splits);}
    public void resume(long now) throws IOException {
        if (!paused || stopped || now<0) throw new IllegalStateException("resume");
        append("resume "+now);
    }
    public Update event(String kind,long now,Movement.Segment move, HeartRate heart) throws IOException {
        if (!kind.matches("sample|pause|lap|mark|stop")) throw new IllegalArgumentException("event");
        if (stopped || (paused && !kind.equals("stop"))) throw new IllegalStateException("inactive");
        if (now<last || (now==last && kind.equals("sample"))) return new Update(status(),Collections.emptyList());
        long dt=paused?0:now-last;
        if (dt==0) move=null;
        if (move==null) move=new Movement.Segment(0,"unknown",null);
        if (move.mm()<0 || move.mm()>11.0*dt || !move.source().matches("gps|imu|anchor|unknown")
            || ((move.source().equals("unknown") || move.source().equals("anchor")) && move.mm()!=0)
            || (move.point()!=null && !move.point().valid())) throw new IllegalArgumentException("movement");
        String bpm=heart==null?"-":Integer.toString(heart.usable()?heart.bpm():0);
        String point=move.point()==null?"":" "+move.point().lat()+" "+move.point().lon();
        return append(kind+" "+dt+" "+move.mm()+" "+move.source()+" "+bpm+point);
    }
    public void close() throws IOException { file.close(); }
}
