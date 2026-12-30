import {spawnSync} from 'node:child_process';
import {readdirSync,mkdirSync} from 'node:fs';
const src='android/recorder/src/main/java/app/aero/stride';
mkdirSync('build/classes',{recursive:true});
const files=[src,'tests'].flatMap(d=>readdirSync(d).filter(n=>n.endsWith('.java')&&!n.startsWith('Android')).map(n=>d+'/'+n));
const out=spawnSync('java',['-m','jdk.compiler/com.sun.tools.javac.Main','-source','17','-target','17','-Xlint:-options','-d','build/classes',...files],{stdio:'inherit'});
if(out.error)throw out.error;
process.exitCode=out.status??1;
