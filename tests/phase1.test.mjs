import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mixed,native,replay} from '../scripts/replay.mjs';
import {calendar,goal,events,intake,compile} from '../core/index.ts';

test('the V2 mixed fixture resumes halfway into a 400 and survives a torn write',()=>{
  const r=replay();
  assert.equal(r.uniqueTransitions,9);
  assert.equal(r.activeMs,1750000);
  assert.equal(r.metres,4300);
});
test('inherited Aero BPM vectors with the original storage range',()=>{
  const vectors=JSON.parse(readFileSync('tests/vectors/heart.json','utf8'));
  const bpm=native('heart',...vectors.map(([hex])=>hex)).split('\n').map(x=>JSON.parse(x));
  assert.deepEqual(bpm,vectors.map(([,b])=>b));
});
test('compiler excludes drafts, counts optional final walk and computes budgets',()=>{
  assert.throws(()=>compile(mixed));
  assert.throws(()=>compile({...mixed,status:'draft'},{fixtures:true}));
  const s=compile(mixed,{fixtures:true,minMps:4});
  assert.equal(s.fixedMm,1600000);assert.equal(s.maxSeconds,1750);assert.equal(s.maxMetres,null);
  const walk={phase:'walk',seconds:60,target:'easy'};
  const run={phase:'work',seconds:60,target:'easy'};
  const b={repeat:8,work:run,between:{...walk,seconds:120},includeLastRecovery:true};
  const w={...mixed,blocks:[{...walk,seconds:300},b,{...walk,seconds:300}]};
  assert.equal(compile(w,{fixtures:true}).fixedMs,34*60000);
  for(const bad of [{...run,metres:10},{...walk,seconds:NaN},{...b,repeat:0}])
    assert.throws(()=>compile({...mixed,blocks:[bad]},{fixtures:true}));
});
test('mile through marathon, speed and pace units, event-exclusive dates',()=>{
  for(const metres of [...Object.values(events),8242.5]) {
    const g=goal({metres,mph:8});
    assert.equal(g.secPerMile,450);
    assert.ok(Math.abs(goal({metres,kph:g.kph}).timeSec-g.timeSec)<1e-7);
  }
  for(let n=4;n<=30;n++) {
    const p=calendar('2028-03-02',n);
    assert.equal(p.dates.length,n*7);
    assert.equal(p.dates.at(-1),'2028-03-01');
    assert.ok(p.dates.includes('2028-02-29'));
  }
  assert.throws(()=>goal({metres:5000,mph:6,timeSec:1200}));
  assert.throws(()=>calendar('2027-02-29',8));
});
const base={today:'2027-01-04',experience:5,reportedWeeklyM:80000,weeklyLimitM:60000,
  cleared:true,daysMonSun:[0,60,60,60,60,90,0],longDays:[5],verifiedEventLevel:5,wantsDoubles:true};
test('separate weekly exposure, ceiling, evidence and double opt-in',()=>{
  const history=[1,8,15,22].map((d,i)=>({id:'r'+i,sport:'run',day:'2026-12-'+String(31-d).padStart(2,'0'),metres:5000}));
  const runner=intake({...base,history:[...history,history[0],{...history[0],sport:'bike',metres:200000}]});
  assert.equal(runner.openingWeeklyCeilingM,5000);
  assert.equal(runner.doublesEligible,false);
  assert.equal(intake({...base,history:[]}).level,1);
  assert.equal(intake(base).distanceReview,true);
  assert.equal(intake({...base,history,cleared:false,priorDoubles:true}).openingWeeklyCeilingM,0);
});

import {recording,activity,progress} from '../core/index.ts';
import paused from '../examples/paused.json' with {type:'json'};
test('UI restores the first rep, suppresses missing HR and keeps stopped separate from finished',()=>{
 const steps=compile(mixed,{fixtures:true}).steps;
 const model=recording(paused,steps);
 assert.equal(model.stepNumber,2);
 assert.equal(model.current.phase,'work');
 assert.equal(model.next.phase,'walk');
 assert.deepEqual(model.remaining,{value:200,unit:'metres'});
 assert.deepEqual(model.commands,['resume','stop']);
 assert.equal(model.heartBpm,null);
 assert.throws(()=>recording(paused,steps.slice(1)));
 assert.throws(()=>activity(paused,'2027-01-01'));
 const end={...paused,stopped:true};
 assert.equal(recording(end,steps).state,'ended-early');
 const row=activity(end,'2027-01-01','calendar-A');
 const summary=progress([row,{...row}],row.day,row.day);
 assert.equal(summary.metres,1400);
 assert.deepEqual(summary.completedSlots,[]);
});

import {compileManual} from '../core/index.ts';
test('manual entries can play but are never automatic prescriptions',()=>{
 const mine={...mixed,status:'manual'};
 assert.equal(compileManual(mine).wire,compile(mixed,{fixtures:true}).wire);
 assert.throws(()=>compile(mine,{fixtures:true}));
 assert.throws(()=>compileManual(mixed));
 assert.throws(()=>compileManual({...mine,blocks:[{phase:'work',seconds:-1,target:'open'}]}));
});

import {paceWindow} from '../core/index.ts';
test('live pace recovers after a GPS gap without including missing distance or paused time',()=>{
 const read=paceWindow();
 const at=(t,unknownMs=0,paused=false)=>read({...pausedSnapshot,unknownMs,paused,
   frame:{...pausedSnapshot.frame,activeMs:t*1000,mm:t*4000}});
 const pausedSnapshot=paused;
 assert.equal(at(0),null);
 assert.equal(at(5),null);
 assert.equal(at(10),.25);
 assert.equal(at(11,1000),null);
 assert.equal(at(16,1000),null);
 assert.equal(at(21,1000),.25);
 assert.equal(at(21,1000,true),null);
 assert.equal(at(22,1000),null);
});
