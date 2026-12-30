import {epoch,uniqueRuns} from './intake.ts';
import type {Exposure} from './intake.ts';
import {compile} from './workouts.ts';
import type {Workout} from './workouts.ts';

export type Session={
  id:string,day:string,start:string,workout:Workout,minMps:number,maxMps:number,
  minLevel:number,maxLevel:number, intent:string, demanding:boolean, recoveryH:number,locked?:boolean
};
export type Limits={
  today:string,event:string,zone:string,level:number,daysMonSun:number[],weeklyLimitM:number,
  restDates:string[],dateMinutes?:Record<string,number>,completed:Exposure[],
  doublesEligible:boolean, longDays:number[], cleared:boolean, recoveryUntil?:string,
  completedTodayMinutes?:number
};
const monday=(day:number)=>day-((day+3)%7+7)%7;
function instant(s:string) {
  const t=Date.parse(s);
  if(!Number.isFinite(t)||!/(Z|[+-]\d\d:\d\d)$/.test(s)) throw new RangeError('timestamp with offset required');
  return t;
}
function localDay(ms:number,zone:string) {
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(ms);
  const value=(k:string)=>parts.find(p=>p.type===k)?.value;
  return [value("year"),value("month"),value("day")].join("-");
}
const valid=(n:number)=>Number.isFinite(n)&&n>=0;
const level=(n:number)=>Number.isInteger(n)&&n>=1&&n<=5;

/** Validate the complete proposed future schedule for the logged-in runner.
 * Limits use actuals only. Out-of-window and unknown doses need explicit review.
 * The caller may only enable synthetic fixtures in tests.
 */
export function conflicts(proposed:Session[], limits:Limits, fixtures=false):string[] {
  const l=limits, first=epoch(l.today), race=epoch(l.event);
  if(!level(l.level)||l.daysMonSun.length!==7||!valid(l.weeklyLimitM)||
     !l.daysMonSun.every(x=>valid(x)&&x<=1440)||!valid(l.completedTodayMinutes??0)||
     !l.longDays.every(d=>Number.isInteger(d)&&d>=0&&d<=6)) throw new Error('limits');
  const errors=new Set<string>();
  const ids=new Set<string>();
  const spent=new Map<string,number>([[l.today,(l.completedTodayMinutes??0)*60]]);
  const weekly=new Map<number,number>();
  const counts=new Map<string,number>();
  const history=uniqueRuns(l.completed);
  for(const r of history) {
    const t=epoch(r.day);
    if(t>first) throw new Error('future actual');
    const week=monday(t);
    weekly.set(week,(weekly.get(week)??0)+r.metres);
    counts.set(r.day,(counts.get(r.day)??0)+1);
  }
  let recover=l.recoveryUntil?instant(l.recoveryUntil):-Infinity;
  let lastEnd=-Infinity, lastDate="";
  for(const s of [...proposed].sort((a,b)=>instant(a.start)-instant(b.start))) {
    const d=epoch(s.day), week=monday(d), dow=d-week, start=instant(s.start);
    if(!s.id||ids.has(s.id)) throw new Error('session id');
    ids.add(s.id);
    const fail=(why:string)=>errors.add(s.id+":"+why);
    if(d<first||d>=race) fail("date");
    if(l.cleared!==true||l.restDates.includes(s.day)) fail("rest");
    if(!level(s.minLevel)||!level(s.maxLevel)||l.level<s.minLevel||l.level>s.maxLevel) fail("level");
    if(!valid(s.recoveryH)||typeof s.demanding!=="boolean") throw new Error('recovery');
    const dose=compile(s.workout,{fixtures,minMps:s.minMps,maxMps:s.maxMps});
    if(dose.maxSeconds===null||dose.maxMetres===null) throw new Error("unknown dose");
    const end=start+dose.maxSeconds*1000;
    if(localDay(start,l.zone)!==s.day||localDay(end-1,l.zone)!==s.day) fail("local-day");
    const total=(spent.get(s.day)??0)+dose.maxSeconds;
    spent.set(s.day,total);
    const cap=l.dateMinutes?.[s.day]??l.daysMonSun[dow];
    if(!valid(cap)||cap>1440||total>cap*60) fail("time");
    const distance=(weekly.get(week)??0)+dose.maxMetres;
    weekly.set(week,distance);
    if(distance>l.weeklyLimitM) fail("weekly-limit");
    const longest=Math.max(0,...history.filter(r=>d-epoch(r.day)>=1&&d-epoch(r.day)<=30).map(r=>r.metres));
    if(!longest || dose.maxMetres*10>11*longest) fail("distance-review");
    const count=(counts.get(s.day)??0)+1;
    counts.set(s.day,count);
    if(count>2 || (count===2 && (!l.doublesEligible||l.level<4))) fail("double");
    if(count===2 && (lastDate!==s.day || start-lastEnd<6*3600000)) fail("spacing-review");
    if(start<lastEnd || (s.demanding && start<recover)) fail("recovery");
    if(s.intent==="long" && !l.longDays.includes(dow)) fail("long-day-review");
    lastDate=s.day; lastEnd=end;
    recover=Math.max(recover,end+s.recoveryH*3600000);
  }
  return [...errors];
}

/** The candidate pool and ranking come from a reviewed event-specific library.
 * Return only options that pass the same whole-calendar checks as the primary. */
export function choices(id:string, plan:Session[], pool:Session[], limits:Limits, fixtures=false) {
  const slot=plan.find(s=>s.id===id);
  if(!slot) throw new Error("missing session");
  const seen=new Set<string>();
  const options=[];
  for(const option of [slot,...pool]) {
    if((slot.locked && option!==slot) || option.intent!==slot.intent) continue;
    const s={...option,day:slot.day,start:slot.start,id};
    if(conflicts(plan.map(x=>x.id===id?s:x),limits,fixtures).length) continue;
    const dose=compile(s.workout,{fixtures,minMps:s.minMps,maxMps:s.maxMps});
    const fingerprint=dose.wire.slice(dose.wire.indexOf(';'));
    if(seen.has(fingerprint)) continue;
    seen.add(fingerprint);
    options.push({session:s,seconds:dose.maxSeconds!,metres:dose.maxMetres!});
  }
  const [recommended,...rest]=options;
  if(!recommended) return {recommended:null,shorter:null,different:null};
  const shorter=rest.find(x=>x.seconds<recommended.seconds)??null;
  const structure=(workout:Workout)=>compile(workout,{fixtures}).steps
    .map(s=>s.phase+("seconds" in s?"-time":"-distance")).join("/");
  const primaryShape=structure(recommended.session.workout);
  const different=rest.find(x=>x!==shorter && structure(x.session.workout)!==primaryShape)??null;
  return {recommended,shorter,different};
}
