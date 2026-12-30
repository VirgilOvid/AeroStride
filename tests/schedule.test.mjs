import test from 'node:test';
import assert from 'node:assert/strict';
import {conflicts,choices,calendar} from '../core/index.ts';
const base={today:'2027-01-04',event:'2027-02-01',zone:'America/New_York',level:3,
 daysMonSun:Array(7).fill(65),weeklyLimitM:12000,restDates:[],
 completed:[{id:'prior',sport:'run',day:'2027-01-02',metres:7000}],
 doublesEligible:false,longDays:[6],cleared:true};
const session=(id='A',day=4,min=30)=>({id,day:'2027-01-0'+day,start:'2027-01-0'+day+'T08:00:00-05:00',
 workout:{id,version:1,status:'fixture',blocks:[{phase:'work',seconds:min*60,target:'easy'}]},
 minLevel:1,maxLevel:5,minMps:2,maxMps:3,intent:'base',demanding:false,recoveryH:0});
const errors=(runs,l={})=>conflicts(runs,{...base,...l},true);
test('locked double cannot override a red day, time, level or exposure',()=>{
 const forced={...session('A',4,145),minLevel:5,locked:true};
 const e=errors([forced],{restDates:[base.today]});
 for(const k of ['level','rest','time','distance-review','weekly-limit']) assert.ok(e.includes('A:'+k));
 assert.deepEqual(errors([],{cleared:false}),[]);
});
test('weekly distance includes completed running and deduplicates by activity ID',()=>{
 const r={...base.completed[0],id:'today',day:base.today,metres:4000};
 const l={completed:[...base.completed,r,r,{...r,id:'bike',sport:'bike',metres:60000}]};
 assert.deepEqual(errors([session('A',5)],l),[]);
 assert.deepEqual(errors([session('A',5),session('B',6)],l),['B:weekly-limit']);
 assert.ok(errors([session()],{completed:[]}).includes('A:distance-review'));
});
test('five levels and all 27 windows respect race day and calendar constraints',()=>{
 for(let level=1;level<=5;level++) for(let weeks=4;weeks<=30;weeks++) {
    const p=calendar(base.event,weeks);
    const s={...session(),day:p.start,start:p.start+'T12:00:00Z'};
    const l={level,today:p.start,completed:[{...base.completed[0],day:new Date(Date.parse(p.start)-86400000).toISOString().slice(0,10)}]};
    assert.deepEqual(errors([s],l),[]);
    assert.ok(errors([{...s,day:p.event,start:p.event+'T12:00:00Z'}],l).includes('A:date'));
 }
});
test('double spacing, actual elapsed recovery and local-day checks',()=>{
 const a=session(),b={...session('B'),start:'2027-01-04T13:00:00-05:00'};
 assert.ok(errors([a,b]).includes('B:double'));
 assert.deepEqual(errors([a,b],{level:5,doublesEligible:true}),['B:spacing-review']);
 assert.deepEqual(errors([a,{...b,start:'2027-01-04T17:00:00-05:00'}],{level:5,doublesEligible:true}),[]);
 assert.ok(errors([{...a,recoveryH:48},{...session('B',6),demanding:true}]).includes('B:recovery'));
 assert.ok(errors([{...a,start:'2027-01-04T23:50:00-05:00'}]).includes('A:local-day'));
});
test('alternatives are distinct and rest takes precedence',()=>{
 const a=session(),pool=[session('D'),session('B',4,20),session('C',4,25)];
 assert.equal(choices('A',[a],pool,base,true).different,null);
 const split=session('split');
 split.workout.blocks=[{repeat:2,work:{phase:'work',seconds:720,target:'easy'},
   between:{phase:'walk',seconds:60,target:'easy'}}];
 pool.push(split);
 const r=choices('A',[a],pool,base,true);
 assert.equal(choices('A',[{...a,locked:true}],pool,base,true).shorter,null);
 assert.equal(choices('A',[{...a,locked:true}],pool,{...base,dateMinutes:{[base.today]:25}},true).recommended,null);
 assert.deepEqual([r.recommended.seconds,r.shorter.seconds,r.different.seconds],[1800,1200,1500]);
 assert.equal(choices('A',[a],pool,{...base,cleared:false},true).recommended,null);
});
