import * as T from "three";
import { chartDistance,ringSpecs } from "../solar/solar-catalog.js";
import { makeCatalogObject,beltLayer,setBodyAttitude,setCometTail } from "../solar/solar-objects.js";

// Shared cartography: both the original Atlas and the bridge use the same
// JPL catalogue, positions, proportions, materials, rings, belts and objects.
export function atlasEntries(world){
 const rings=Object.keys(ringSpecs).filter(n=>n!=="Saturno").map(parent=>({
  name:"Anelli di "+parent,group:"Regione",parent,
  source:"https://science.nasa.gov/solar-system/",detail:"Anelli deboli: luminosità aumentata per renderli visibili."
 }));
 return [...world.catalog.bodies,...rings].map(entry=>({...entry,
  body:world.byName.get(entry.group==="Regione"&&entry.parent?entry.parent:entry.name)
 }));
}
export function buildAtlasSystem(asset,world){
 const systems=new T.Group();
 const objects=world.bodies.map(body=>{
  const built=makeCatalogObject(asset,body,{tails:true});
  built.world.position.fromArray(body.position);systems.add(built.world);
  return {...built,body};
 });
 const belts=[beltLayer(2.1,3.3,0xbca4a7),beltLayer(30,50,0x657da5,{count:3200,size:.26})];
 systems.add(...belts);
 const arr=[],rnd=(i,j)=>{const a=Math.sin(i*12.138+j*73.33)*43758.7;return a-Math.floor(a);};
 for(let i=0;i<4200;i++){
  const y=rnd(i,1)*2-1,a=rnd(i,2)*Math.PI*2,r=chartDistance(2000+98000*rnd(i,3)),f=Math.sqrt(1-y*y)*r;
  arr.push(Math.cos(a)*f,y*r,Math.sin(a)*f);
 }
 const geometry=new T.BufferGeometry();geometry.setAttribute("position",new T.Float32BufferAttribute(arr,3));
 const cloud=new T.Points(geometry,new T.PointsMaterial({color:0x7f9bbb,size:1.04,opacity:.30,transparent:true,depthWrite:false}));
 cloud.visible=false;
 return {systems,objects,belts,cloud,update(){
  for(const item of objects){
   const b=item.body;
   item.world.visible=b.ephemerisAvailable!==false;
   item.world.position.fromArray(b.position);
   setBodyAttitude(item,b.axes,b.rotation);setCometTail(item,b.position);
  }
  if(world.motion)for(const belt of belts)belt.userData.orbitDays((world.epochSeconds-world.motion.start)/86400);
 }};
}

export function atlasLanguage(lang){
const english={Sole:"Sun",Mercurio:"Mercury",Venere:"Venus",Terra:"Earth",Luna:"Moon",Marte:"Mars",Giove:"Jupiter",Saturno:"Saturn",Urano:"Uranus",Nettuno:"Neptune",Plutone:"Pluto",Ganimede:"Ganymede",Encelado:"Enceladus",Titano:"Titan",Tritone:"Triton",Caronte:"Charon",Cerere:"Ceres",Titania:"Titania",Fobos:"Phobos",Deimos:"Deimos","Fascia principale":"Asteroid belt","Fascia di Kuiper":"Kuiper belt","Nube di Oort":"Oort cloud","Anelli di Saturno":"Saturn’s rings","Anelli di Giove":"Jupiter’s rings","Anelli di Urano":"Uranus’s rings","Anelli di Nettuno":"Neptune’s rings"};
const categories={Stella:"Star",Pianeta:"Planet","Pianeta nano":"Dwarf planet",Luna:"Moon",Asteroide:"Asteroid",Cometa:"Comet",Sonda:"Spacecraft",Regione:"Region"};
const isIt=lang==="it",txt=(a,b)=>isIt?a:b;
 const name=b=>isIt?b.name:(english[b.name]||b.name),cat=g=>isIt?g:(categories[g]||g);
 return {name,cat,txt};
}
