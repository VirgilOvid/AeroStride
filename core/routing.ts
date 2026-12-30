/** Server-only module. Use one instance per key, behind authenticated request handlers.
 * The caller must obtain consent before sending route points to the provider. */
export type Point = [number,number] | [number,number,number];
export type Route = {
  points:Point[], metres:number, ascentM:number|null, descentM:number|null,
  provider:"openrouteservice", attribution:string, licence:string
};
const endpoint="https://api.heigit.org/openrouteservice/v2/directions/foot-walking/geojson";
const validPoint=(p:Point)=>Array.isArray(p)&&(p.length===2||p.length===3)&&p.every(Number.isFinite)
    && Math.abs(p[0])<=180 && Math.abs(p[1])<=90;

export function routeClient({key,perMinute=40,perDay=2000,perPerson=20,request=fetch,now=Date.now}:{
  key:string, perMinute?:number, perDay?:number, perPerson?:number, request?:typeof fetch, now?:()=>number
}) {
  if (!key||![perMinute,perDay,perPerson].every(n=>Number.isSafeInteger(n)&&n>=0)) throw Error('routing configuration');
  let attempts:{at:number,owner:string}[]=[];
  let next=0;
  async function directions(owner:string,points:Point[],loop?:{length:number,seed:number}) {
    if(!owner || !points.every(validPoint)) throw new Error("invalid route");
    const t=now();
    attempts=attempts.filter(x=>t-x.at<86400000);
    if (t<next || attempts.length>=perDay || attempts.filter(x=>t-x.at<60000).length>=perMinute ||
        attempts.filter(x=>x.owner===owner && t-x.at<3600000).length>=perPerson) throw Error("route quota");
    attempts.push({at:t,owner});
    const body={coordinates:points.map(p=>p.slice(0,2)),elevation:true,
      options:loop?{round_trip:{...loop,points:4}}:undefined};
    const response=await request(endpoint,{method:"POST",redirect:"error",signal:AbortSignal.timeout(12000),
        headers:{Authorization:key,"Content-Type":"application/json"},body:JSON.stringify(body)});
    if(response.status===429) {
      const retry=Number(response.headers.get("retry-after"));
      next=now()+1000*(retry>0 && Number.isFinite(retry)?retry:60);
      throw Error("route quota");
    }
    if(!response.ok) throw Error("route provider unavailable");
    const obj=await response.json();
    const feature=obj?.features?.[0], geometry=feature?.geometry, coords=geometry?.coordinates;
    const summary=feature?.properties?.summary;
    if (geometry?.type!=="LineString" || !Array.isArray(coords) || coords.length<2 || coords.length>20000 ||
        !coords.every(validPoint)||!Number.isFinite(summary?.distance)||summary.distance<=0)
      throw Error("invalid route geometry");
    const gain=(n:unknown)=>typeof n==="number"&&Number.isFinite(n)&&n>=0?n:null;
    const result:Route={points:coords,metres:summary.distance,ascentM:gain(feature.properties.ascent??summary.ascent),
      descentM:gain(feature.properties.descent??summary.descent),provider:"openrouteservice",
      attribution:"© openrouteservice.org by HeiGIT | © OpenStreetMap contributors",
      licence:"https://creativecommons.org/licenses/by-sa/4.0/"};
    return result;
  }
  return {
    segment:(owner:string,from:Point,to:Point)=>directions(owner,[from,to]),
    async path(owner:string,points:Point[]) {
      if(!Array.isArray(points)||points.length<2||points.length>30) throw Error("invalid route");
      return directions(owner,points);
    },
    async loop(owner:string,origin:Point,length:number,variant=0) {
      if(!Number.isSafeInteger(variant)||variant<0||variant>9999)throw Error("invalid route");
      if(!Number.isFinite(length)||length<100||length>100000) throw Error("loop distance");
      for (const seed of [17,31,47]) {
        const result=await directions(owner,[origin],{length:Math.round(length),seed:seed+variant*53});
        if(Math.abs(result.metres-length)<=length*0.12) return result;
      }
      throw Error("No close loop. Adjust distance or draw manually.");
    }
  };
}
