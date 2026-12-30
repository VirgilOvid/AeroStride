import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {compile} from '../core/workouts.ts';

export const mixed = {id:'mixed', version:1, status:'fixture', blocks:[
  {phase:'warmup',seconds:600,target:'easy'},
  {repeat:4,work:{phase:'work',metres:400,target:'controlled'},
    between:{phase:'walk',seconds:90,target:'easy'}},
  {phase:'cooldown',seconds:480,target:'easy'}
]};
export function native(...args) {
  return execFileSync('java',['-cp','build/classes','app.aero.stride.Replay',...args],{encoding:'utf8'}).trim();
}
export function replay() {
  const root=mkdtempSync(join(tmpdir(),'aerostride-'));
  try {return JSON.parse(native(root,compile(mixed,{fixtures:true}).wire));}
  finally {rmSync(root,{recursive:true,force:true});}
}
if(import.meta.main) console.log(JSON.stringify(replay(),null,2));
