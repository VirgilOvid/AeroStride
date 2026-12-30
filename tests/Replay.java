package app.aero.stride;

import java.nio.file.*;
import java.util.*;
import static app.aero.stride.Movement.*;

public class Replay {
    static void check(boolean ok,String message) {
        if (!ok) throw new AssertionError(message);
    }
    static HeartRate read(String hex) { return HeartRate.parse(HexFormat.of().parseHex(hex)); }
    static Segment delta(int mm) { return new Segment(mm,"gps",null); }

    public static void main(String[] args) throws Exception {
        if(args[0].equals("catalog")) {
            for(int i=1;i<args.length;i++) {
                var workout=new Workout(args[i]);
                var player=new Player(workout);
                for(var step:workout.steps) {
                    boolean timed=step.unit().equals("ms");
                    var splits=player.feed(timed?step.amount():step.amount()/3,
                                           timed?step.amount()*3:step.amount(),false);
                    check(splits.size()==1,"step transition");
                }
                check(player.frame().done(),"session completion");
            }
            System.out.println(args.length-1);
            return;
        }
        if(args[0].equals("heart")) {
            for(int i=1;i<args.length;i++) {
                HeartRate h=read(args[i]);
                System.out.println(h==null || h.bpm()<=0 || h.bpm()>=255?"null":Integer.toString(h.bpm()));
            }
            return;
        }
        Path root=Path.of(args[0]);
        var workout=new Workout(args[1]);
        UUID user=UUID.randomUUID(), other=UUID.randomUUID(), id=UUID.randomUUID();
        long now=10000;
        var cues=new HashSet<Integer>();
        // Use the compiled mixed fixture end-to-end, including a process restart.
        try(var log=RunLog.create(root,user,id,workout,now)) {
            try { RunLog.recover(root,other,id); throw new AssertionError("cross-owner read"); }
            catch(NoSuchFileException | java.io.FileNotFoundException expected) {}
            try { RunLog.delete(root,other,id); throw new AssertionError("cross-owner removal"); }
            catch(NoSuchFileException expected) {}
            try { RunLog.create(root,user,id,workout,now); throw new AssertionError("duplicate"); }
            catch(FileAlreadyExistsException expected) {}
            for(int i=1;i<=600;i++) {
                now+=1000;
                var point=new Fix(38+i*0.00002,-78,5);
                var update=log.event("sample",now,new Segment(2000,"gps",point),i==1?read("0096"):null);
                if(i==1) check(update.status().heartBpm()==150,"heart");
                if(i==7) check(update.status().heartBpm()==null,"stale");
                update.cues().forEach(c->check(cues.add(c.index()),"repeat cue"));
            }
            check(log.status().frame().index()==1,"warmup");
            check(log.route().size()==600,"track");
            check(log.event("sample",now,delta(1000),null).cues().isEmpty(),"duplicate sample");
            log.event("pause",now,null,null);
            now+=15000;
            log.resume(now);
            for(int i=0;i<50;i++) log.event("sample",now+=1000,delta(4000),null);
            check(log.status().frame().remaining()==200000,"partial rep");
        }
        var file=root.resolve("aerostride-v1").resolve(user.toString()).resolve(id+".run");
        Files.write(file,new byte[]{0,0,0},StandardOpenOption.APPEND);
        try(var log=RunLog.recover(root,user,id)) {
            check(log.status().paused() && log.splits().size()==1 && log.route().size()==600,"recovery");
            now=3000; // clock origin changed
            log.resume(now);
            while(!log.status().stopped()) {
                var frame=log.status().frame();
                check(frame.activeMs()<1800000,"stalled");
                var u=log.event("sample",now+=1000,delta(frame.unit().equals("mm")?4000:2000),null);
                u.cues().forEach(c->check(cues.add(c.index()),"replayed cue"));
            }
            var f=log.status().frame();
            check(f.done() && f.activeMs()==1750000 && f.mm()==4300000 && cues.size()==9,"totals");
        }
        try(var log=RunLog.recover(root,user,id)) {
            check(log.status().stopped() && log.splits().size()==9,"finished result");
            System.out.printf("{\"session\":\"%s\",\"activeMs\":%d,\"metres\":%d,\"uniqueTransitions\":%d,\"restored\":true}%n",
               id,log.status().frame().activeMs(),log.status().frame().mm()/1000,cues.size());
        }
        RunLog.delete(root,user,id);
        check(!Files.exists(file),"deletion");
        for(String source:List.of("imu","unknown")) {
            var one=new Workout("v1:trim:1;walk,ms,1500,easy");
            try(var log=RunLog.create(root,user,id,one,0)) {
                var move=new Segment(source.equals("imu")?4000:0,source,null);
                var end=log.event("sample",2000,move,null).status();
                check(end.stopped() && end.frame().activeMs()==1500,"end truncation");
                check(end.estimatedMm()==end.frame().mm(),"estimate at end");
                check(end.unknownMs()==(source.equals("unknown")?1500:0),"unknown at end");
            }
            RunLog.delete(root,user,id);
        }
        var easy=new Workout("v1:easy:1;work,ms,60000,easy");
        try(var log=RunLog.create(root,user,id,easy,0)) {
            log.event("mark",10000,delta(30000),read("0096"));
            check(!log.status().stopped() && log.status().frame().remaining()==50000,"marker ended run");
            check(log.laps().size()==1 && log.laps().get(0).bpm()==150,"lap heart rate");
            log.event("sample",11000,null,null);
            log.event("mark",12000,delta(1000),null);
        }
        try(var log=RunLog.recover(root,user,id)) {
            check(log.laps().size()==2 && log.laps().get(1).uncertain(),"lap recovery");
            check(!log.uncertainLap() && log.status().frame().index()==0,"manual marker advanced workout");
        }
        RunLog.delete(root,user,id);
        selfTest();
    }
    static void selfTest() throws Exception {
        check(read("012c01").bpm()==300 && !read("012c01").usable(),"wide");
        check(read("0096").contact()==null && !read("0478").usable(),"contact");
        var rr=read("1e78050000020002");
        check(rr.contact() && rr.energyKj()==5 && rr.rrMs().equals(List.of(500.,500.)),"rr");
        check(read("107800").malformedTail() && read("10780000").rrMs().isEmpty(),"bad rr");
        var gps=new Movement(false,1.25);
        gps.sample(1000,new Fix(38,-78,6),0);
        check(gps.sample(1000,new Fix(38.000036,-78,5),0).mm()>3900,"gps");
        long total=0;
        for(int i=0;i<60;i++) total+=gps.sample(1000,null,0).mm();
        check(total==0,"frozen speed under loss");
        check(gps.sample(1000,new Fix(39,-77,3),0).mm()==0,"no jump on return");
        gps.reset();
        for(int i=0;i<12;i++) check(gps.sample(1000,null,2).mm()==(i<10?2500:0),"bounded IMU");
        var indoor=new Movement(true,0);
        check(indoor.sample(1000,new Fix(38,-78,5),3).mm()==0,"no invented treadmill distance");
        var p=new Player(new Workout("v1:example:1;work,mm,4000,controlled;walk,ms,3000,easy;work,mm,10000,easy"));
        check(p.feed(2000,8000,true).size()==1 && p.frame().remaining()==2000,"interpolate + auto lap");
        p.feed(2000,0,false);
        check(p.frame().remaining()==10000,"timed walk without movement");
        check(p.feed(60000,0,false).isEmpty(),"distance holds without signal");
        check(p.feed(0,0,true).get(0).manual() && p.frame().done(),"manual");
    }
}
