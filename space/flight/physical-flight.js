import { physics,unpack } from "../solar/solar-catalog.js";
export const AU_KM=149597870.7;
export const TOUR=["Terra","Luna","Marte","Giove","Saturno","Urano","Nettuno","Plutone"];
const norm=v=>{const n=Math.hypot(...v);return n<1e-10?[0,1,0]:v.map(x=>x/n);};
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,n)=>a.map(v=>v*n);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0), len=v=>Math.hypot(...v);
const clamp=x=>Math.min(1,Math.max(0,x));
const cubic=(a,b,c,d,t)=>a.map((v,i)=>v*(1-t)**3+3*b[i]*(1-t)**2*t+3*c[i]*(1-t)*t*t+d[i]*t**3);
export const realCenter=body=>unpack(body.positionKm);
export const physicalRadius=body=>physics[body.name]?.[0]||null;
const extent=body=>Math.max(physicalRadius(body)||(body.illustrative?body.radius:.008),.008);
function flybyRange(body){
 if(body.name==="Saturno")return extent(body)*5.1;
 if(body.name==="Urano"||body.name==="Nettuno")return extent(body)*4.4;
 if(body.group==="Sonda")return .125;
 return extent(body)*3.3;
}
export function approach(body){
 const c=realCenter(body),sunward=norm(mul(c,-1)),away=body.name==="Sole"?norm([.70,.28,-1]):norm(add(sunward,[0,.36,0]));
 return add(c,mul(away,flybyRange(body)));
}
function squaredClearance(a,b,c) {
 const d=sub(b,a),from=sub(c,a),k=clamp(dot(d,from)/Math.max(1e-18,dot(d,d)));
 const delta=sub(from,mul(d,k));return dot(delta,delta);
}
export function buildLeg(from,to,bodies,{leaveInnerMargin=false}={}){
 const end=approach(to),center=realCenter(to),span=len(sub(end,from)),ringRadius=to.name==="Saturno"?3.42:1.75;
 if(span<1e-7)return {nodes:[from,end],lengthKm:0,duration:1,at:()=>end.slice()};
 const objects=bodies.filter(b=>b.positionKm&&physicalRadius(b)).map(b=>({
  center:realCenter(b),r:extent(b)*(b.name==="Saturno"?2.45:b.name==="Urano"?2.08:b.name==="Nettuno"?2.63:1.08)
 }));
 if(leaveInnerMargin)for(const obj of objects){
  const clearance=len(sub(from,obj.center));
  obj.r=Math.min(obj.r,clearance*.999);
 }
 const outward=norm(sub(end,center));
 const nearest=bodies.filter(b=>b.positionKm).reduce((best,b)=>len(sub(realCenter(b),from))<len(sub(realCenter(best),from))?b:best,to);
 const outwardStart=norm(sub(from,realCenter(nearest)));
 const bend=Math.min(span*.46,flybyRange(to)*ringRadius);
 let path=null,control=null;
 for(const f of [.095,-.095,.20,-.20,.36,-.36,.62,-.62]){
  const a=add(add(from,mul(outwardStart,Math.min(span*.28,Math.max(extent(nearest)*5, span*.045)))),[0,span*f,0]);
  const b=add(add(end,mul(outward,bend)),[0,span*f*.62,0]);
  const points=Array.from({length:361},(_,i)=>cubic(from,a,b,end,i/360));
  // Every point of the cubic is within this conservative second-derivative
  // bound of its test chord; keep that same clearance for the rendered curve.
  const secondDerivative=6*Math.max(len(add(sub(from,mul(a,2)),b)),len(add(sub(a,mul(b,2)),end)));
  function chordSafe(obj,p,q,t0,t1,depth=0){
   const bound=secondDerivative*(t1-t0)**2/8;
   if(squaredClearance(p,q,obj.center)>=(obj.r+bound)**2)return true;
   if(depth===9)return false;
   const mid=(t0+t1)*.5,m=cubic(from,a,b,end,mid);
   if(len(sub(m,obj.center))<obj.r)return false;
   return chordSafe(obj,p,m,t0,mid,depth+1)&&chordSafe(obj,m,q,mid,t1,depth+1);
  }
  const ok=points.slice(1).every((p,i)=>objects.every(o=>chordSafe(o,points[i],p,i/360,(i+1)/360)));
  if(ok){path=points;control=[from,a,b,end];break;}
 }
 if(!path)throw Error("Non c’è una rotta di sorvolo sicura verso "+to.name);
 const arc=[0];
 for(let i=1;i<path.length;i++)arc.push(arc[i-1]+len(sub(path[i],path[i-1])));
 const lengthKm=arc.at(-1),duration=Math.max(16,Math.min(42,19+3*Math.log10(Math.max(1,lengthKm/100000))));
 function atDistance(distance){
  const s=Math.max(0,Math.min(lengthKm,distance));
  let lo=0,hi=arc.length-1;
  while(hi-lo>1){const mid=(hi+lo)>>1;if(arc[mid]<s)lo=mid;else hi=mid;}
  // Only approximate the arc-length parameter, not the position itself:
  // evaluating the original curve removes kinks from the sampled polyline.
  const parameter=(lo+(s-arc[lo])/(arc[hi]-arc[lo]||1))/(arc.length-1);
  return cubic(...control,parameter);
 }
 function at(fraction){
  const p=clamp(fraction);
  return atDistance(lengthKm*(p*p*p*(p*(6*p-15)+10)));
 }
 const tangents=path.map((_,i)=>{
  const t=i/(path.length-1);
  return norm(add(add(mul(sub(control[1],control[0]),(1-t)**2),
   mul(sub(control[2],control[1]),2*t*(1-t))),mul(sub(control[3],control[2]),t*t)));
 });
 return {nodes:path,lengthKm,duration,at,atDistance,arc,tangents};
}
export function createPhysicalFlight(bodies,{initial="Terra",dwell=6}={}){
 const byName=new Map(bodies.filter(x=>x.positionKm).map(b=>[b.name,b]));
 let target=byName.get(initial),position=approach(target),previous=position.slice(),leg=null,t=0,hold=0,automatic=true,boost=false,speed=0,blocked=null,pace=1;
 const index=()=>Math.max(0,TOUR.indexOf(target.name));
 function headTo(name){
  const to=byName.get(name);
  if(!to||to===target&&!leg)return false;
  try {
   const next=buildLeg(position,to,bodies);target=to;leg=next;t=0;hold=0;automatic=true;blocked=null;return true;
  } catch(e){blocked=e.message;return false;}
 }
 function tick(dt){
  dt=Math.max(0,Math.min(.10,dt));speed=0;
  if(!automatic)return;
  if(!leg){
   hold+=dt;
   if(hold>=dwell&&!blocked){const next=TOUR[index()+1];if(next)headTo(next);}
   return;
  }
  previous=position;
  pace+=((boost?2.6:1)-pace)*(1-Math.exp(-dt*3.25));
  t=Math.min(leg.duration,t+dt*pace);position=leg.at(t/leg.duration);
  if(dt>0)speed=len(sub(position,previous))/dt;
  if(t>=leg.duration){leg=null;hold=0;boost=false;pace=1;}
 }
 function get(){
  const targetKm=realCenter(target);
  return {position:position.slice(),target,targetKm,speed,automatic,boost,blocked,traveling:Boolean(leg),
   distanceKm:len(sub(position,targetKm)),progress:leg?clamp(t/leg.duration):1,distanceOfLegKm:leg?.lengthKm||0,
   eta:leg?(leg.duration-t)/(boost?2.6:1):0,route:leg?leg.nodes.filter((_,i)=>i%6===0):[]};
 }
 return {get,headTo,tick,togglePause(){automatic=!automatic;},toggleBoost(){if(leg)boost=!boost;}};
}
