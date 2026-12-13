import * as T from "three";
import {ellipsoid,ease} from "./earth-data.js";
import {makeLandingParty} from "../lunar/surface-party.js?v=landing-resume2";

// One measured test clearing; no real-world permission or blanket landing claim.
export const napoliLandingSite={lat:40.845,lon:14.21736,bearing:57};
const RAD=Math.PI/180,northKm=111.1,eastKm=lat=>111.32*Math.cos(lat*RAD);
const profile=[
 [0,1900,420],[.20,245,130],[.43,29,30],[.66,3.8,6.1],
 [.81,.40,.73],[.92,.048,.062],[1,0,0],
];

export function earthLandingRoute(t,site=napoliLandingSite){
 t=T.MathUtils.clamp(t,0,1);
 const i=Math.max(1,profile.findIndex(x=>x[0]>=t));
 const [ta]=profile[i-1],[tb]=profile[i],width=tb-ta,s=(t-ta)/width;
 // Log scale spans orbital and walking distances; monotone Hermite
 // tangents keep the intermediate milestones from pausing or snapping.
 function at(col,offset){
  const value=j=>Math.log(profile[j][col]+offset);
  const secant=j=>(value(j+1)-value(j))/(profile[j+1][0]-profile[j][0]);
  const tangent=j=>{
   if(j===0||j===profile.length-1)return 0;
   const a=secant(j-1),b=secant(j);return 2*a*b/(a+b);
  };
  return Math.max(0,Math.exp((2*s**3-3*s*s+1)*value(i-1)+(s**3-2*s*s+s)*width*tangent(i-1)+
   (-2*s**3+3*s*s)*value(i)+(s**3-s*s)*width*tangent(i))-offset);
 }
 const alt=t===1?0:at(1,.004),distance=t===1?0:at(2,.009);
 const bearing=site.bearing*RAD;
 return {lat:site.lat-distance*Math.cos(bearing)/northKm,
  lon:site.lon-distance*Math.sin(bearing)/eastKm(site.lat),alt,bearing:site.bearing,dip:31*ease(alt/3.8),
  distance};
}

export function inspectEarthLandingSite(site,spec,elevation,isSea,tile){
 const {lat,lon}=site;
 if(!tile?.bbox||!tile?.buildings?.length)return null;
 const [south,west,north,east]=tile.bbox;
 const zone=95,dLat=zone/(northKm*1000),dLon=zone/(eastKm(lat)*1000);
 if(lat-dLat<Math.max(south,spec.south)||lat+dLat>Math.min(north,spec.north)||
    lon-dLon<Math.max(west,spec.west)||lon+dLon>Math.min(east,spec.east))return null;
 let lo=Infinity,hi=-Infinity;
 for(let a=-4;a<=4;a++)for(let b=-4;b<=4;b++){
  if(Math.hypot(a,b)>4.4)continue;
  const y=lat+a*dLat/4,x=lon+b*dLon/4,h=elevation(y,x);
  if(!Number.isFinite(h)||h<.006||isSea(y,x))return null;
  lo=Math.min(lo,h);hi=Math.max(hi,h);
 }
 let near=Infinity;
 for(const building of tile.buildings){
  const ring=building[5]?.[0];if(!ring?.length)continue;
  let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;
  for(let i=0;i<ring.length;i+=2){
   const y=(ring[i]+tile.origin[0])/1e6,x=(ring[i+1]+tile.origin[1])/1e6;
   a=Math.min(a,y);b=Math.min(b,x);c=Math.max(c,y);d=Math.max(d,x);
  }
  near=Math.min(near,Math.hypot(Math.max(0,a-lat,lat-c)*northKm*1000,Math.max(0,b-lon,lon-d)*eastKm(lat)*1000));
 }
 if(near<105||hi-lo>.035)return null;
 return {dry:true,buildingClearanceM:near,terrainRangeM:(hi-lo)*1000};
}

export function createEarthLanding({scene,center,terrain,site=napoliLandingSite}){
 const host=new T.Group();scene.add(host);
 const party=makeLandingParty(host,{includeMother:false});
 const up=new T.Vector3(),east=new T.Vector3(),north=new T.Vector3(),right=new T.Vector3(),nose=new T.Vector3();
 const basis=new T.Matrix4(),partyCam=new T.Vector3(),partyAim=new T.Vector3();
 const baseHeight=terrain.heightAt(site.lat,site.lon);
 const ground=new T.Vector3(...ellipsoid(site.lat,site.lon,baseHeight)),sample=new T.Vector3();
 const finalRight=new T.Vector3(),finalNose=new T.Vector3(),finalUp=new T.Vector3();
 const cache=new Map();
 function orient(lat,lon,bearing){
  const a=lat*RAD,b=lon*RAD,h=bearing*RAD;
  up.set(Math.cos(a)*Math.cos(b),Math.sin(a),-Math.cos(a)*Math.sin(b));
  east.set(-Math.sin(b),0,-Math.cos(b));north.crossVectors(up,east).normalize();
  nose.copy(north).multiplyScalar(Math.cos(h)).addScaledVector(east,Math.sin(h));
  right.crossVectors(up,nose).normalize();basis.makeBasis(right,up,nose);
 }
 orient(site.lat,site.lon,site.bearing);
 finalRight.copy(right);finalNose.copy(nose);finalUp.copy(up);
 function floor(x,z){
  const key=Math.round(x*8)+":"+Math.round(z*8);
  if(cache.has(key))return cache.get(key);
  const y=site.lat+(finalRight.dot(northAtSite)*x+finalNose.dot(northAtSite)*z)/(northKm*1000);
  const lon=site.lon+(finalRight.dot(eastAtSite)*x+finalNose.dot(eastAtSite)*z)/(eastKm(site.lat)*1000);
  sample.fromArray(ellipsoid(y,lon,terrain.heightAt(y,lon))).sub(ground);
  const m=sample.dot(finalUp)*1000;
  if(cache.size>800)cache.clear();
  cache.set(key,m);return m;
 }
 const northAtSite=north.clone(),eastAtSite=east.clone();
 let ready=false;
 const loaded=party.loaded.then(value=>{ready=value;return value;});
 function update(route,phase,t,dt,controls){
  const surface=route.alt<.15?terrain.heightAt(route.lat,route.lon):baseHeight;
  const datum=T.MathUtils.lerp(surface,baseHeight,ease((route.alt-.005)/.145));
  host.position.fromArray(ellipsoid(route.lat,route.lon,datum)).add(center);
  orient(route.lat,route.lon,route.bearing);
  party.setSite(basis,floor);
  party.draw(route.alt,phase,1,t);
  if(phase==="outside")party.tick(dt,controls);
 }
 function view(camera,phase){
  if(!ready)return false;
  party.view(phase,1,partyCam,partyAim);
  camera.position.copy(partyCam);camera.up.copy(up);camera.lookAt(partyAim);
  return true;
 }
 return {loaded,update,view,reset:party.reset,get ready(){return ready;},debug:()=>party.debug(),behind:camera=>party.viewMetrics(camera.position)};
}
