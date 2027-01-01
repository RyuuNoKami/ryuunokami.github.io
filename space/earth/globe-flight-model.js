import {EARTH_A,EARTH_E2,EARTH_F,ellipsoid} from "./earth-data.js";

export const RELIEF_WIDTH=720, RELIEF_HEIGHT=360, MIN_CLEARANCE=.035;
const RAD=Math.PI/180;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function descentPitch(alt){
 const altitude=clamp(Math.log1p(Math.max(0,alt)/10)/Math.log1p(160),0,1);
 return -(5.2+71*altitude**1.62)*RAD;
}
const angleDelta=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));
export function degreesWrapped(value){return ((value+180)%360+360)%360-180;}
export function geographicPosition([x,y,z]){
 const p=Math.hypot(x,z), lon=Math.atan2(-z,x)/RAD;
 if(p<1e-8)return {lat:y>=0?90:-90,lon,alt:Math.abs(y)-EARTH_A*(1-EARTH_F)};
 let lat=Math.atan2(y,p*(1-EARTH_E2));
 for(let k=0;k<6;k++){
  const n=EARTH_A/Math.sqrt(1-EARTH_E2*Math.sin(lat)**2);
  lat=Math.atan2(y+EARTH_E2*n*Math.sin(lat),p);
 }
 const n=EARTH_A/Math.sqrt(1-EARTH_E2*Math.sin(lat)**2);
 return {lat:lat/RAD,lon,alt:p/Math.cos(lat)-n};
}
export function reliefSampler(bytes){
 if(bytes.byteLength!==RELIEF_WIDTH*RELIEF_HEIGHT*2)throw new Error("Invalid global relief dimensions");
 const data=new DataView(bytes);
 const at=(x,y)=>data.getInt16(2*(y*RELIEF_WIDTH+((x%RELIEF_WIDTH+RELIEF_WIDTH)%RELIEF_WIDTH)),true)/1000;
 return (lat,lon)=>{
  const x=(degreesWrapped(lon)+180)/360*RELIEF_WIDTH-.5;
  const y=clamp((90-lat)/180*RELIEF_HEIGHT-.5,0,RELIEF_HEIGHT-1),i=Math.floor(x),j=Math.floor(y);
  const a=x-i,b=y-j,k=Math.min(RELIEF_HEIGHT-1,j+1);
  return ((1-a)*at(i,j)+a*at(i+1,j))*(1-b)+((1-a)*at(i,k)+a*at(i+1,k))*b;
 };
}
export function createGlobeFlight(start,heightAt){
 const state={...start,yaw:110*RAD,pitch:descentPitch(start.alt),speed:0,sideSpeed:0,roll:0,surface:Math.max(0,heightAt(start.lat,start.lon)),transportYaw:0};
 let pitchAssist=true;
 state.alt=clamp(state.alt,Math.max(0,heightAt(state.lat,state.lon))+MIN_CLEARANCE,18000);
 function step(keys,dt) {
  dt=clamp(dt,0,.1);
  state.yaw=(state.yaw+(keys.yaw||0)*dt+Math.PI*2)%(Math.PI*2);
  if(keys.pitch||keys.looking||keys.aim)pitchAssist=false;
  if(keys.aim){
   const maxTurn=dt*.82;
   state.yaw+=clamp(angleDelta(state.yaw,keys.aim.yaw),-maxTurn,maxTurn);
   state.pitch+=clamp(keys.aim.pitch-state.pitch,-maxTurn,maxTurn);
  }
  state.roll=angleDelta(0,state.roll+(keys.roll||0)*dt*.9);
  if(pitchAssist&&(keys.thrust||0)>0&&!keys.brake){
   // As the horizon expands during entry, raise the nose progressively.
   // A deliberate vertical input takes control for the rest of the session.
   state.pitch+=(descentPitch(state.alt)-state.pitch)*(1-Math.exp(-dt*1.35));
  }
  state.pitch=clamp(state.pitch+(keys.pitch||0)*dt,-89.7*RAD,89.7*RAD);
  const clearanceAtStart=Math.max(0,state.alt-state.surface);
  const normalTop=(.09+clearanceAtStart*.98)*(keys.boost?2.45:1);
  const top=Math.min(normalTop,keys.speedLimit??Infinity);
  const cosAlignment=keys.aim?Math.sin(state.pitch)*Math.sin(keys.aim.pitch)+Math.cos(state.pitch)*Math.cos(keys.aim.pitch)*Math.cos(angleDelta(state.yaw,keys.aim.yaw)):1;
  const usable=clamp((cosAlignment-.72)/.28,0,1);
  const goal=keys.brake?0:(keys.thrust||0)*top*usable;
  state.speed+=(goal-state.speed)*(1-Math.exp(-dt*(keys.brake?4.6:1.55)));
  // Speed lag at orbital boost must not carry kilometres of momentum into
  // a shallow atmospheric layer in one frame. This is a gameplay envelope.
  state.speed=clamp(state.speed,-top*1.25,top*1.25);
  const lateral=keys.brake?0:(keys.side||0)*top*.24;
  state.sideSpeed+=(lateral-state.sideSpeed)*(1-Math.exp(-dt*(keys.brake?4.6:2.1)));
  const distance=state.speed*dt,along=distance*Math.cos(state.pitch),across=state.sideSpeed*dt;
  const travelled=Math.hypot(along,across);
  const bearing=state.yaw+Math.atan2(across,along),arc=travelled/(EARTH_A+state.alt);
  // Parallel transport keeps a ship heading across the seam and poles even
  // when its velocity is sideways or backwards.
  const a=state.lat*RAD,lon=state.lon*RAD,sa=Math.sin(a),ca=Math.cos(a);
  const b=Math.asin(clamp(sa*Math.cos(arc)+ca*Math.sin(arc)*Math.cos(bearing),-1,1));
  const dl=Math.atan2(Math.sin(bearing)*Math.sin(arc)*ca,Math.cos(arc)-sa*Math.sin(b));
  state.transportYaw=0;
  if(arc>1e-10){
   const reverse=Math.atan2(-Math.sin(dl)*ca,Math.cos(b)*sa-Math.sin(b)*ca*Math.cos(dl));
   state.transportYaw=angleDelta(bearing,reverse+Math.PI);
   state.yaw+=state.transportYaw;
  }
  state.lat=b/RAD;state.lon=degreesWrapped((lon+dl)/RAD);
  state.surface=Math.max(0,heightAt(state.lat,state.lon));
  const vertical=(keys.climb||0)*top*.31+distance*Math.sin(state.pitch)/Math.max(dt,1e-8);
  const clearance=Math.max(0,state.alt-state.surface);
  const descentLimit=.12+clearance*.47;
  state.alt=clamp(state.alt+Math.max(vertical,-descentLimit)*dt,state.surface+MIN_CLEARANCE,18000);
  return state;
 }
 return {state,step,position:()=>ellipsoid(state.lat,state.lon,state.alt)};
}

const feather=x=>{const t=clamp(x,0,1);return t*t*(3-2*t);};
export function regionMix(lat,lon,{west,south,east,north}){
 const x=(lon-west)/(east-west),y=(lat-south)/(north-south);
 return feather(Math.min(x,1-x,y,1-y)/.13);
}
export function mergeEarthElevation(global,region,spec){
 return (lat,lon)=>{
  const amount=regionMix(lat,lon,spec),coarse=global(lat,lon);
  return amount>0?Math.max(0,coarse)*(1-amount)+Math.max(0,region(lat,lon))*amount:coarse;
 };
}

export function dockingPermission(position,velocity,capture,outward){
 const delta=position.map((x,i)=>x-capture[i]);
 const range=Math.hypot(...delta),inFront=delta.reduce((sum,x,i)=>sum+x*outward[i],0)>=-.020;
 return {range,canDock:range<=.22&&inFront&&Math.abs(velocity)<=.075};
}
