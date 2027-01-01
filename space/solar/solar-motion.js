// Geometric Horizons vectors in km and km/s. The renderer uses
// X=ecliptic X, Y=ecliptic Z, Z=-ecliptic Y; this is a proper rotation.
const DAY=86400, DEG=Math.PI/180, ECLIPTIC=84381.448/3600*DEG;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const add=(a,b)=>a.map((v,i)=>v+b[i]);
export const sceneAxes=([x,y,z])=>[x,z,-y];
const sin=d=>Math.sin(d*DEG),cos=d=>Math.cos(d*DEG);
const cross=([x,y,z],[X,Y,Z])=>[y*Z-z*Y,z*X-x*Z,x*Y-y*X];
const equatorialToScene=([x,y,z])=>sceneAxes([x,y*Math.cos(ECLIPTIC)+z*Math.sin(ECLIPTIC),-y*Math.sin(ECLIPTIC)+z*Math.cos(ECLIPTIC)]);
const poly=(a,t)=>a.reduceRight((sum,k)=>k+t*sum,0);

// Generic NAIF text-PCK attitude model: RA and DEC in centuries, prime
// meridian in days, phase angles in Julian centuries. Axes are right-handed.
export function orientationAt(model,utcSeconds){
 if(!model)return null;
 const {terms,phases,periodic}=model;
 // TT is currently UTC+69.184s; TT-TDB is negligible for this visual model.
 const days=(utcSeconds-946728000+69.184)/DAY,centuries=days/36525;
 let ra=poly(terms[0],centuries),dec=poly(terms[1],centuries),w=poly(terms[2],days);
 const samples=Math.max(...periodic.map(row=>row.length));
 for(let i=0;i<samples;i++){
  const a=poly(phases[i],centuries);
  ra+=(periodic[0][i]??0)*sin(a);
  dec+=(periodic[1][i]??0)*cos(a);
  w+=(periodic[2][i]??0)*sin(a);
 }
 const pole=[cos(dec)*cos(ra),cos(dec)*sin(ra),sin(dec)];
 const node=[-sin(ra),cos(ra),0],quadrature=cross(pole,node);
 const prime=node.map((v,i)=>v*cos(w)+quadrature[i]*sin(w));
 return [equatorialToScene(prime),equatorialToScene(pole),equatorialToScene(cross(prime,pole))];
}
export function vectorAt(rows,elapsed,step){
 const t=clamp(elapsed/step,0,rows.length-1),i=Math.min(Math.floor(t),rows.length-2),u=t-i;
 const a=rows[i],b=rows[i+1],u2=u*u,u3=u2*u;
 return [0,1,2].map(j=>(2*u3-3*u2+1)*a[j]+(u3-2*u2+u)*step*a[j+3]+
                         (-2*u3+3*u2)*b[j]+(u3-u2)*step*b[j+3]);
}
export function makeSolarMotion(data){
 const start=Date.parse(data.epochUtc)/1000,end=Date.parse(data.endUtc)/1000;
 const {bodies,orientation}=data,ids=Object.keys(bodies),series=new Map();
 if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end||!orientation.sun)throw Error("Invalid Horizons epoch");
 function addSeries(id,visiting=new Set()){
  if(series.has(id))return;
  if(visiting.has(id)||!bodies[id])throw Error("Invalid Horizons parent: "+id);
  visiting.add(id);
  const item=bodies[id],step=item.stepSeconds,first=item.startUtc?Date.parse(item.startUtc)/1000:start;
  const last=first+(item.rows.length-1)*step;
  if(!Number.isFinite(first)||!Number.isFinite(step)||step<=0||item.rows.length<2||
    item.rows.some(row=>row.length!==6||!row.every(Number.isFinite)))throw Error("Invalid Horizons vectors: "+id);
  if(!item.probe&&(first>start||last<end))throw Error("Incomplete natural-body trajectory: "+id);
  if(item.parent!=="sun")addSeries(item.parent,visiting);
  series.set(id,{...item,first,last});
 }
 for(const id of ids)addSeries(id);
 const time=seconds=>clamp(seconds,start,end);
 function sample(seconds){
  const at=time(seconds),out={sun:{positionKm:[0,0,0],axes:orientationAt(orientation.sun,at),available:true}};
  for(const [id,item] of series){
   const parent=out[item.parent];
   const available=parent.available&&at>=item.first&&at<=item.last;
   out[id]={positionKm:add(parent.positionKm,vectorAt(item.rows,at-item.first,item.stepSeconds)),
    axes:orientationAt(orientation[id],at),available};
  }
  return out;
 }
 function track(id,{relative=false,max=256}={}){
  const reference=!relative&&data.referenceTracks?.[id];
  if(reference?.length){
   const count=Math.max(2,Math.min(reference.length,max));
   return Array.from({length:count},(_,i)=>reference[Math.round(i*(reference.length-1)/(count-1))]);
  }
  const entry=series.get(id);
  if(!entry)return [];
  const count=Math.max(2,Math.min(entry.rows.length,max));
  return Array.from({length:count},(_,i)=>{
   const at=entry.first+(entry.last-entry.first)*i/(count-1);
   const position=(key,epoch)=>{
    if(key==="sun")return [0,0,0];
    const record=series.get(key);
    return add(position(record.parent,epoch),vectorAt(record.rows,epoch-record.first,record.stepSeconds));
   };
   return relative?vectorAt(entry.rows,at-entry.first,entry.stepSeconds):position(id,at);
  });
 }
 return {start,end,time,sample,track,ids:["sun",...ids]};
}
export async function loadSolarMotion(url){
 const response=await fetch(url);
 if(!response.ok)throw Error("JPL motion data unavailable");
 const bytes=await response.arrayBuffer();
 const packed=new Uint8Array(bytes,0,2);
 const text=packed[0]===31&&packed[1]===139?
  await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text():
  new TextDecoder().decode(bytes);
 return makeSolarMotion(JSON.parse(text));
}
// A visible tab's simulation advances at 1x, never at the flight boost rate.
export function makeSolarClock(motion,now=Date.now()/1000){
 let seconds=motion.time(now);
 return {get seconds(){return seconds;},step(dt){seconds=motion.time(seconds+Math.max(0,dt));return seconds;}};
}
