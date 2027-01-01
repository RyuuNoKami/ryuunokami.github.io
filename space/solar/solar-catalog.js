import { routeBodies } from "./unity-world.js";
import { loadSolarMotion } from "./solar-motion.js";
const AU=149597870.7;
const ids={Sole:"sun",Mercurio:"mercury",Venere:"venus",Terra:"earth",Luna:"moon",Marte:"mars",Giove:"jupiter",Saturno:"saturn",Urano:"uranus",Nettuno:"neptune"};
// Model identity and physical radius are independent of readable flight/map size.
export const physics={
 Sole:[695700,7.25],Mercurio:[2439.7,.03],Venere:[6051.8,177.4],Terra:[6371,23.44],Luna:[1737.4,6.68],
 Marte:[3389.5,25.19],Giove:[69911,3.13],Saturno:[58232,26.73],Urano:[25362,97.77],Nettuno:[24622,28.32],
 Cerere:[469.7,4],Plutone:[1188.3,119.6],Haumea:[780,0],Makemake:[715,0],Eris:[1163,0],Fobos:[11.08,0],Deimos:[6.2,0],
 Io:[1821.6,0],Europa:[1560.8,0],Ganimede:[2634.1,0],Callisto:[2410.3,0],Encelado:[252.1,0],Titano:[2574.7,0],
 Titania:[788.9,0],Tritone:[1353.4,0],Caronte:[606,0],Vesta:[262.7,0],Bennu:[.246,0],Ryugu:[.448,0],
};
export const visual={
 Sole:[0xffb056,16,"Object_56"],Mercurio:[0xa0958b,1.05,"Object_5"],Venere:[0xe8c196,2.1,"Object_8"],
 Terra:[0x6095d9,2.2,"Object_11"],Luna:[0xbbbbbc,.84,"Object_34"],Marte:[0xcc7757,1.42,"Object_14"],
 Giove:[0xdfb082,8.5,"Object_17"],Saturno:[0xddbd86,6.4,"Object_20"],Urano:[0x9fe0dd,4.2,"Object_25"],Nettuno:[0x557fbf,4.05,"Object_28"],
 Io:[0xd6ba66],Europa:[0xc4b49e],Ganimede:[0x9c8d7f],Callisto:[0x78675d],Encelado:[0xdae6ee],Titano:[0xc89854],
 Tritone:[0xabc4d4],Plutone:[0xb99783],Eris:[0xc6c0b9],Makemake:[0xb67e62],Caronte:[0xa29d9e],Haumea:[0xa5adbd],
 Bennu:[0x6a6865],Ryugu:[0x867c76],
};
export const ringSpecs={
 Saturno:[[74658,92000,.54],[92000,117580,.92],[122170,136775,.75],[139800,140220,.32]],
 Giove:[[122500,129000,.23]],Urano:[[41800,51200,.43]],Nettuno:[[53200,53800,.28],[62930,63030,.33]],
};
export function chartDistance(au){return Math.asinh(au/.17)*33;}
export function unpack([x,y,z]){return [x,z,-y];}
const normalize=v=>{const len=Math.hypot(...v)||1;return v.map(x=>x/len);};
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,n)=>a.map(v=>v*n);
function radial(xyz){
 const v=unpack(xyz),r=Math.hypot(...v);
 return mul(normalize(v),chartDistance(r/AU));
}
export function catalogWorld(catalog,motion=null) {
 const bodies=[],byName=new Map(),byId=new Map();
 for(const entry of catalog.bodies){
  if(!entry.positionKm)continue;
  const [radiusKm,tilt]=physics[entry.name]||[null,0];
  const [color,radius,mesh]=visual[entry.name]||[entry.group==="Sonda"?0xd4e5e9:0xa19692];
  const body={...entry,id:ids[entry.name]||entry.name, label:entry.name,color,mesh,radiusKm,tilt,
    radius:radius??(entry.group==="Pianeta nano"?1.05:entry.group==="Luna"?.52:entry.group==="Sonda"?.43:.45),
    position:radial(entry.positionKm),rotation:0,region:false};
  byName.set(body.name,body);byId.set(body.id,body);bodies.push(body);
 }
 let epochSeconds=motion?.start;
 function setTime(seconds){
  epochSeconds=seconds;
  if(motion)for(const [id,state] of Object.entries(motion.sample(seconds))){
   const body=byId.get(id);
   if(!body)continue;
   body.positionKm=state.positionKm;body.axes=state.axes;body.dynamic=true;body.ephemerisAvailable=state.available;
   body.position=radial(body.positionKm);
  }
  for(const body of bodies){
   const parent=byName.get(body.parent);
   if(!parent)continue;
   const local=sub(body.positionKm,parent.positionKm),n=Math.hypot(...local);
   body.position=add(parent.position,mul(normalize(unpack(local)),parent.radius+4+Math.asinh(n/100000)*2.8));
  }
 }
 setTime(motion?.start);
 const earth=byId.get(routeBodies.core),sun=byId.get("sun");
 const spawn=()=>add(earth.position,add(mul(normalize(sub(earth.position,sun.position)),15),[0,6,0]));
 const solid=bodies.filter(b=>b.group==="Pianeta"||b.group==="Pianeta nano"||b.group==="Luna"||b.group==="Stella");
 const missing=motion&&bodies.filter(b=>!b.dynamic);
 if(missing?.length)throw Error("Missing orbital data: "+missing.map(b=>b.label).join(", "));
 return {bodies,solid,byName,byId,get spawn(){return spawn();},catalog,motion,setTime,get epochSeconds(){return epochSeconds;},
  update(day){for(const b of bodies)if(!b.dynamic)b.rotation=day*.17/(1+b.radius*.12);}};
}
export async function loadCatalog(){
 const read=async path=>{
  const response=await fetch(new URL(path,import.meta.url));
  if(!response.ok)throw Error("JPL catalogue unavailable: "+path);
  return response.json();
 };
 const [catalog,ephemeris]=await Promise.all([
  read("../../experiments/terra-luna/solar-atlas.json"),loadSolarMotion(new URL("../assets/solar-motion.json.gz",import.meta.url))
 ]);
 if(!catalog.bodies?.length)throw Error("Empty solar catalogue");
 return catalogWorld(catalog,ephemeris);
}
