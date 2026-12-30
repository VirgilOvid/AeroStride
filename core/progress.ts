import type {Exposure} from './intake.ts';
import {uniqueRuns,epoch} from './intake.ts';
export type Activity=Exposure & {activeMs:number,unknownMs:number,estimatedMm:number,
  laps?:import("./telemetry.ts").Lap[],sessionId?:string,finished:boolean,workoutId?:string,mixedLong?:boolean,load?:"easy"|"quality"|"long"};
export function progress(rows:Activity[],firstDay:string,lastDay:string) {
  const from=epoch(firstDay), to=epoch(lastDay);
  if(to<from) throw new RangeError("dates");
  const distinct=new Map<string,Activity>();
  for(const row of rows) {
    if(row.sport!=="run") continue;
    const prior=distinct.get(row.id);
    if(prior && (prior.activeMs!==row.activeMs || prior.unknownMs!==row.unknownMs ||
      prior.estimatedMm!==row.estimatedMm || prior.finished!==row.finished ||
      prior.sessionId!==row.sessionId || prior.load!==row.load || prior.workoutId!==row.workoutId || prior.mixedLong!==row.mixedLong)) throw new Error("conflicting activity");
    if(![row.activeMs,row.unknownMs,row.estimatedMm].every(x=>Number.isSafeInteger(x)&&x>=0)
      || row.activeMs===0 || row.unknownMs>row.activeMs || row.estimatedMm>row.metres*1000)
      throw new RangeError("activity");
    distinct.set(row.id,row);
  }
  const selected=uniqueRuns(rows).filter(r=>epoch(r.day)>=from && epoch(r.day)<=to)
    .map(r=>distinct.get(r.id)!);
  return {
    sessions:selected.length,days:new Set(selected.map(r=>r.day)).size,
    activeMs:selected.reduce((n,r)=>n+r.activeMs,0),
    metres:selected.reduce((n,r)=>n+r.metres,0),
    longestMeasuredM:Math.max(0,...selected.filter(r=>!r.unknownMs && !r.estimatedMm).map(r=>r.metres))||null,
    uncertain:selected.filter(r=>r.unknownMs||r.estimatedMm).map(r=>r.id),
    completedSlots:[...new Set(selected.flatMap(r=>r.sessionId&&r.finished?[r.sessionId]:[]))]
  };
}
