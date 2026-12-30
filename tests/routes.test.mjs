import test from "node:test";
import assert from "node:assert/strict";
import {routeClient} from "../core/routing.ts";
import {progress} from "../core/index.ts";
const a=[-78,38], b=[-78.01,38.02];
const route=distance=>Response.json({features:[{geometry:{type:"LineString",coordinates:[a,b,a]},properties:{summary:{distance},ascent:20}}]});
test('manual and loop routing, fixed provider, no health input or key in returned route',async()=>{
 let calls=[];
 const api=routeClient({key:"fake-secret",perMinute:3,request:async(url,opts)=>{
   assert.equal(url,'https://api.heigit.org/openrouteservice/v2/directions/foot-walking/geojson');
   assert.equal(opts.headers.Authorization,'fake-secret');
   calls.push(JSON.parse(opts.body));
   return route(calls.length===3?5100:3400);
 }});
 assert.equal((await api.segment('test',a,b)).ascentM,20);
 assert.deepEqual(calls[0],{coordinates:[a,b],elevation:true});
 const r=await api.loop('test',a,5000);
 assert.equal(r.metres,5100);
 assert.ok(!JSON.stringify(r).includes('fake-secret'));
 assert.notEqual(calls[1].options.round_trip.seed,calls[2].options.round_trip.seed);
 await assert.rejects(api.segment('other',b,a),/quota/);
 assert.equal(calls.length,3);
});
test('quota and invalid points fail without routing more traffic',async()=>{
 let calls=0;
 const api=routeClient({key:'fixture',request:async()=>{calls++;return new Response(null,{status:429})}});
 await assert.rejects(api.segment('x',[181,62],b),/invalid/);
 await assert.rejects(api.loop('x',a,5000),/quota/);
 await assert.rejects(api.segment('x',a,b),/quota/);
 assert.equal(calls,1);
});
test('two sessions, duplicate import, separate cycling, uncertainty and calendar link',()=>{
 const a={id:'one',sport:'run',day:'2027-01-05',metres:5000,activeMs:1800000,
   unknownMs:0,estimatedMm:0,finished:true,sessionId:'slot'};
 const b={...a,id:'two',metres:6000,unknownMs:12000,finished:false};
 assert.deepEqual(progress([a,b,{...a},{...a,sport:'bike',metres:98000}],a.day,a.day),
  {sessions:2,days:1,activeMs:3600000,metres:11000,longestMeasuredM:5000,uncertain:['two'],completedSlots:['slot']});
});
