/** Public host contract. Units never depend on the display preference. */
export type Phase = "warmup" | "work" | "recover" | "walk" | "drill" | "cooldown";
export type Step = {phase: Phase, target: string} &
  ({seconds:number, metres?:never} | {metres:number, seconds?:never});
export type Block = Step | {repeat:number, work:Step, between?:Step, includeLastRecovery?:boolean};
export type Workout = {id:string, version:number, status:"draft"|"fixture"|"approved"|"manual", blocks:Block[]};

export function compile(w: Workout, options:{fixtures?:boolean, minMps?:number, maxMps?:number}={}) {
  if (w.status !== "approved" && !(w.status === "fixture" && options.fixtures))
    throw new Error("Unreviewed workout");
  return validate(w,options);
}

/** Only for a session explicitly entered by the runner, never for the scheduler. */
export function compileManual(w:Workout) {
  if(w.status!=="manual") throw Error("manual session required");
  return validate(w,{});
}

function validate(w:Workout,options:{minMps?:number,maxMps?:number}) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(w.id) || !Number.isInteger(w.version) || w.version < 1 ||
      w.version > 999999 || !w.blocks.length || w.blocks.length>256) throw new RangeError("workout");
  const steps:Step[]=[];
  for (const b of w.blocks) {
    if ("repeat" in b) {
      if (!Number.isInteger(b.repeat) || b.repeat < 1 || b.repeat>256) throw new RangeError("repeat");
      for(let n=0;n<b.repeat;n++) {
        steps.push(b.work);
        if (b.between && (n+1 < b.repeat || b.includeLastRecovery)) steps.push(b.between);
      }
    } else steps.push(b);
    if (steps.length>256) throw new RangeError("too many steps");
  }
  let fixedMs=0, fixedMm=0;
  const wire=["v1:"+w.id+":"+w.version];
  for (const s of steps) {
    if (!s || ("seconds" in s) === ("metres" in s) ||
        typeof s.target!=="string" || !/^[a-z0-9_-]{1,40}$/.test(s.target) ||
        !/^(warmup|work|recover|walk|drill|cooldown)$/.test(s.phase)) throw new Error("step");
    const timed=s.seconds!==undefined;
    const value=timed?s.seconds:s.metres;
    if (typeof value!=="number" || !Number.isFinite(value) || value<1 || value>(timed?86400:50000))
      throw new RangeError("step amount");
    const amount=Math.round(value*1000);
    if(timed) fixedMs+=amount; else fixedMm+=amount;
    wire.push([s.phase,timed?"ms":"mm",amount,s.target].join(","));
  }
  const {minMps,maxMps}=options;
  for(const speed of [minMps,maxMps]) {
    if(speed!==undefined && !(Number.isFinite(speed) && speed>0 && speed<=11)) throw new RangeError("speed");
  }
  if (minMps && maxMps && minMps>maxMps) throw new RangeError("speed range");
  return {wire:wire.join(";"),steps, fixedMs, fixedMm,
    maxSeconds: fixedMm && !minMps ? null : Math.ceil((fixedMs+fixedMm/(minMps||1))/1000),
    maxMetres: fixedMs && !maxMps ? null : Math.ceil((fixedMm+fixedMs*(maxMps||0))/1000)};
}
