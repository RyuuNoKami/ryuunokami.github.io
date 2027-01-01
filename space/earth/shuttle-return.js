import {EARTH_A,ellipsoid} from "./earth-data.js";
import {geographicPosition} from "./globe-flight-model.js";

const RAD=Math.PI/180,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const dot=(a,b)=>a.reduce((s,n,i)=>s+n*b[i],0),scale=(a,k)=>a.map(n=>n*k);
const add=(a,b)=>a.map((n,i)=>n+b[i]),sub=(a,b)=>add(a,scale(b,-1)),length=a=>Math.hypot(...a);
const unit=a=>scale(a,1/(length(a)||1));
const ease=t=>t*t*t*(t*(t*6-15)+10);
const linear=(a,b,t)=>a+(b-a)*t;
const onSphere=({lat,lon})=>[Math.cos(lat*RAD)*Math.cos(lon*RAD),Math.sin(lat*RAD),-Math.cos(lat*RAD)*Math.sin(lon*RAD)];
const location=([x,y,z],alt)=>({lat:Math.atan2(y,Math.hypot(x,z))/RAD,lon:Math.atan2(-z,x)/RAD,alt});
const vector=p=>ellipsoid(p.lat,p.lon,p.alt);

export function shuttleBearing(state,vector){
 const [x,y,z]=unit(vector),a=state.lat*RAD,l=state.lon*RAD,sa=Math.sin(a),ca=Math.cos(a),sl=Math.sin(l),cl=Math.cos(l);
 const e=-sl*x-cl*z,n=-sa*cl*x+ca*y+sa*sl*z,u=ca*cl*x+sa*y-ca*sl*z;
 return {yaw:Math.hypot(e,n)>.005?Math.atan2(e,n):state.yaw,pitch:Math.atan2(u,Math.hypot(e,n))};
}
export function createShuttleReturn(from,capture,outward){
 const out=unit(outward),hold=add(capture,scale(out,.12)),entry=add(capture,scale(out,.42));
 const to=geographicPosition(entry),start=vector(from);
 const gap=length(sub(hold,start)),segments=[],offset=sub(start,capture);
 const straight=(a,b,phase="approach")=>segments.push({phase,seconds:clamp(3.2+3.1*Math.log1p(length(sub(b,a))),3.2,12),at:t=>add(a,scale(sub(b,a),t))});
 if(gap<22&&Math.min(from.alt,to.alt)>12){
  const axial=dot(offset,out);
  if(axial>=.04)straight(start,hold);
  else{
   let side=sub(offset,scale(out,axial));
   if(length(side)<.01){const axis=Math.abs(out[1])<.9?[0,1,0]:[1,0,0];side=sub(axis,scale(out,dot(axis,out)));}
   side=scale(unit(side),Math.max(.5,length(side)));
   const abreast=add(add(capture,scale(out,axial)),side),fore=add(entry,side);
   straight(start,abreast);straight(abreast,fore);straight(fore,entry);straight(entry,hold);
  }
 }else{
  const safe=clamp(Math.max(125,to.alt+1.6,Math.min(from.alt,to.alt+250)),125,17990);
  const a=onSphere(from),b=onSphere(to);
  const c=clamp(dot(a,b),-1,1),angle=Math.acos(c);
  let lateral=sub(b,scale(a,c));
  if(length(lateral)<1e-8){
   const axis=Math.abs(a[1])<.9?[0,1,0]:[1,0,0];
   lateral=sub(axis,scale(a,dot(axis,a)));
  }
  lateral=unit(lateral);
  if(Math.abs(safe-from.alt)>.001)segments.push({phase:"clearance",
   seconds:clamp(6+3.1*Math.log1p(Math.abs(safe-from.alt)/9),6,26),
   at:t=>vector({...from,alt:linear(from.alt,safe,t)})});
  if(angle>1e-8)segments.push({phase:"cruise",seconds:clamp(6+2.55*Math.log1p(angle*EARTH_A/20),6,25),
   at:t=>vector(location(add(scale(a,Math.cos(angle*t)),scale(lateral,Math.sin(angle*t))),safe))});
  segments.push({phase:"approach",seconds:clamp(4.5+3*Math.log1p(Math.abs(safe-to.alt)),5,16),
   at:t=>vector({...to,alt:linear(safe,to.alt,t)})});
  straight(entry,hold);
 }
 let index=0,elapsed=0,position=start;
 return {
  update(dt){
   const segment=segments[index];
   if(!segment)return {phase:"hold",done:true,position:hold.slice(),velocity:[0,0,0]};
   const before=position;
   elapsed=Math.min(segment.seconds,elapsed+Math.max(0,dt));
   position=segment.at(ease(elapsed/segment.seconds));
   if(elapsed>=segment.seconds){index++;elapsed=0;}
   const velocity=dt>0?scale(sub(position,before),1/dt):[0,0,0];
   return {phase:segment.phase,done:false,position,velocity};
  },
  hold:hold.slice(),
 };
}
