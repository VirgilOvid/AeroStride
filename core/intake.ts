export const MILE = 1609.344;
export const events = {mile:MILE, "3k":3000, "5k":5000, "10k":10000, tenMiles:10*MILE,
  half:21097.5, marathon:42195} as const;
export type Goal = {metres:number, timeSec?:number, secPerKm?:number, secPerMile?:number, kph?:number, mph?:number};

export function goal(g:Goal) {
  const m=g.metres;
  if (!Number.isFinite(m) || m<MILE || m>events.marathon) throw new RangeError("distance");
  const times:number[]=[];
  if(g.timeSec!==undefined) times.push(g.timeSec);
  if(g.secPerKm!==undefined) times.push(g.secPerKm*m/1000);
  if(g.secPerMile!==undefined) times.push(g.secPerMile*m/MILE);
  if(g.kph!==undefined) times.push(m*3.6/g.kph);
  if(g.mph!==undefined) times.push(m*3600/(g.mph*MILE));
  if (times.some(t=>!Number.isFinite(t) || t<=0 || Math.abs(t-times[0])>1))
    throw new RangeError("invalid or conflicting targets");
  if (!times.length) return {metres:m};
  const t=times[0];
  return {metres:m,timeSec:t,secPerKm:t*1000/m,secPerMile:t*MILE/m,kph:m*3.6/t,mph:m*3600/(MILE*t)};
}

export function epoch(day:string) {
  const t = Date.parse(day+"T00:00:00Z");
  if(!Number.isFinite(t) || new Date(t).toISOString().slice(0,10)!==day) throw new RangeError("date");
  return t/86400000;
}
export function calendar(event:string,weeks:number) {
  if(!Number.isInteger(weeks)||weeks<4||weeks>30) throw new RangeError("weeks");
  const end=epoch(event);
  const dates=Array.from({length:weeks*7},(_,i)=>new Date((end-weeks*7+i)*86400000).toISOString().slice(0,10));
  return {event,weeks,start:dates[0],dates};
}
export type Exposure = {id:string, sport:string, day:string, metres:number};
export function uniqueRuns(rows:Exposure[]) {
  const map=new Map<string,Exposure>();
  for (const row of rows) {
    if(row.sport!=="run") continue;
    epoch(row.day);
    if(!row.id || !Number.isFinite(row.metres) || row.metres<0) throw new Error("activity");
    const old=map.get(row.id);
    if(old && (old.metres!==row.metres || old.day!==row.day)) throw new Error("conflicting duplicate");
    map.set(row.id,row);
  }
  return [...map.values()];
}

export const levels=['Run & walk','Easy running','Structured running','Race preparation','Specialized training'] as const;

/** Provisional coaching categories. Training history may limit, never self-promote.
 * An empty import and zero training are distinct. No pace or mileage prescription. */
export function intake(input:{
  today:string, experience:1|2|3|4|5, reportedWeeklyM:number, weeklyLimitM:number,
  cleared:boolean, daysMonSun:number[], longDays:number[], history?:Exposure[],
  verifiedEventLevel?:number, toleranceReviewed?:boolean, priorDoubles?:boolean, wantsDoubles?:boolean
}) {
  const {experience,reportedWeeklyM,weeklyLimitM,daysMonSun,longDays,verifiedEventLevel}=input;
  const today=epoch(input.today);

  if (![experience,verifiedEventLevel??1].every(x=>Number.isInteger(x)&&x>=1&&x<=5) ||
      ![reportedWeeklyM,weeklyLimitM].every(x=>Number.isFinite(x)&&x>=0) ||
      daysMonSun.length!==7 || daysMonSun.some(x=>!Number.isInteger(x)||x<0||x>1440) ||
      longDays.some(x=>!Number.isInteger(x)||x<0||x>6||!daysMonSun[x])) throw new RangeError("intake");
  const runs=uniqueRuns(input.history??[]).filter(a=>epoch(a.day)<today && a.metres>0);
  const recent=runs.filter(a=>today-epoch(a.day)<=28);
  const weeks=new Set(recent.map(r=>Math.floor((today-epoch(r.day)-1)/7))).size;
  const observed=input.history===undefined?null:recent.reduce((sum,a)=>sum+a.metres,0)/4;
  const exposure=Math.min(reportedWeeklyM,observed??Infinity);
  const dayCounts=new Map<string,number>();
  for(const row of recent) dayCounts.set(row.day,(dayCounts.get(row.day)??0)+1);
  const regular=weeks===4 && dayCounts.size>=8;
  const repeatedDoubles=[...dayCounts.values()].filter(n=>n>1).length>=2;
  const rank=exposure===0?1:Math.min(experience,!regular?2:verifiedEventLevel??3);
  const confirmed=regular && verifiedEventLevel!==undefined;
  return {level:rank,label:levels[rank-1],provisional:!confirmed,observedWeeklyM:observed,
    openingWeeklyCeilingM: input.cleared===true ? Math.min(exposure,weeklyLimitM):0,
    distanceReview: observed===null || observed===0 || !input.cleared,
    doublesEligible: input.toleranceReviewed===true && repeatedDoubles && confirmed && rank>=4 && input.cleared===true && input.priorDoubles===true &&
       input.wantsDoubles===true && weeklyLimitM>0 && daysMonSun.some(Boolean),
    longest30M:Math.max(0,...runs.filter(a=>today-epoch(a.day)<=30).map(a=>a.metres))||null};
}
