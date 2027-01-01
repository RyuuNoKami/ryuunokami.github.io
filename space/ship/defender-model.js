import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { sceneArchive } from "../assets/pack-index.js";
import { loopbackOrigin,packagedSpace,sceneBytes } from "../assets/scene-assets.js";
import { findDefenderNozzles } from "./defender-exhaust.js";
import { loadDefenderShuttle } from "./defender-shuttle.js";
import { createHangarLaunch } from "./defender-launch.js?v=touch-shuttle1";
import { makeDefenderLift } from "./defender-lift.js";
import { createDeckNavigation } from "./defender-navigation.js";
import { canSitAtBridge,getDeckStops } from "./deck-stops.js";
import { bridgeConsoleFootprints } from "./deck-fixtures.js";
import { createBridgePilot } from "./bridge-pilot.js";
import { makeDeckJump,deckRunSpeed,deckWalkSpeed } from "../characters/deck-motion.js";
import { pilotEyeHeight,pilotHeight } from "../characters/pilot-size.js";

export const defenderNames=["defender-ponte.glb","defender-monitor.glb","defender-scocca.glb"];
const url=name=>new URL("../../private-assets/defender/"+name,import.meta.url);
const keys={"defender-ponte.glb":"bridge","defender-scocca.glb":"hull"};
export function defenderAvailable(locationLike=globalThis.location){
 return packagedSpace||loopbackOrigin(locationLike);
}
export async function readDefenderFile(file,loader){
 const head=await file.slice(0,20).arrayBuffer(),v=new DataView(head);
 if(head.byteLength!==20||v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||
   v.getUint32(8,true)!==file.size||v.getUint32(16,true)!==0x4e4f534a)throw Error(file.name+" non è un GLB 2.0 valido");
 const n=v.getUint32(12,true);
 if(n<2||n>25*1024*1024||n+20>file.size)throw Error("Indice GLB non valido");
 const json=JSON.parse(new TextDecoder().decode(await file.slice(20,n+20).arrayBuffer()));
 if([...(json.buffers||[]),...(json.images||[])].some(a=>a.uri))throw Error(file.name+" ha risorse esterne");
 return loader?loader.parseAsync(await file.arrayBuffer(),""):null;
}
export async function getDefenderFiles(names=defenderNames){
 if(!defenderAvailable())return null;
 try{
  return new Map(await Promise.all(names.map(async name=>[name,
   new File([await sceneBytes(keys[name]??name,url(name))],name)
  ])));
 }catch(error){console.warn("Defender assets unavailable",error);return null;}
}

export async function loadTourDefender(){
 const names=defenderNames.filter(name=>!name.includes("-monitor"));
 const files=await getDefenderFiles(names);
 if(!files)return null;
 const loader=new GLTFLoader();
 try {
  const [deck,hull]=await Promise.all(names.map(n=>readDefenderFile(files.get(n),loader)));
  const defender=buildDefender(deck.scene,hull.scene,loader);
  // Load one section at a time; the bridge remains playable during import.
  void loadInteriors(defender,loader);
  return defender;
 }catch(e){console.warn("Defender non disponibile, nave classica attiva.",e);return null;}
}

// UE custom shaders can export a magenta error swatch instead of glass.
// Repair only those known placeholders in the loaded web copy.
function fixExportedPlaceholders(scene){
 const seen=new Set(),mul=(c)=>c&&c.r>.8&&c.g<.04&&c.b>.8;
 scene.traverse(n=>{if(n.isMesh)for(const m of Array.isArray(n.material)?n.material:[n.material]){
  if(!m||seen.has(m)||m.map||m.emissiveMap)continue;seen.add(m);
  if(/glass_panels/i.test(m.name)&&mul(m.color)){
   m.color.setHex(0x427891);m.emissive?.setHex(0x08151f);m.emissiveIntensity=.18;
   m.transparent=true;m.opacity=.27;m.depthWrite=false;m.roughness=.22;m.needsUpdate=true;
  }else if(/stars_inst/i.test(m.name)&&mul(m.emissive)){
   m.color.setHex(0x102536);m.emissive.setHex(0x000000);
   m.transparent=true;m.opacity=.08;m.depthWrite=false;m.needsUpdate=true;
  }
 }});
}

async function loadInteriors(defender,loader){
 try{
  let sections=sceneArchive?.deck;
  if(!packagedSpace){
   const manifest=await fetch(url("defender-interior.json"));
   if(!manifest.ok)return;
   ({sections}=await manifest.json());
  }
  for(const name of sections){
   if(!/^defender-interior-(forward|mid|lower|crew-front|crew-aft)\.glb$/.test(name))continue;
   const files=await getDefenderFiles([name]);
   if(!files)continue;
   const {scene}=await readDefenderFile(files.get(name),loader);
   fixExportedPlaceholders(scene);
   defender.addInterior(scene,name);
  }
 }catch(e){console.warn("Defender: some interior decks could not be loaded.",e);}
}

function buildDefender(deck,hull,loader){
 const bounds=o=>new T.Box3().setFromObject(o);
 const db=bounds(deck);
 const f=new T.Vector3(0,0,1),center=db.getCenter(new T.Vector3());
 const chair=deck.getObjectByName("SM_BossChair");
 const chairBox=chair?bounds(chair):null;
 const seat=chairBox?chairBox.getCenter(new T.Vector3()).addScaledVector(f,.63)
  :center.clone().addScaledVector(f,-5.45);
 seat.y=chairBox?chairBox.max.y-.30:Math.max(db.min.y+1.69,center.y-.35);
 const heading=Math.atan2(f.x,-f.z);
 const bridge=new T.Group(),layout=new T.Group(),root=new T.Group();
 // The three exports share the same authored Unreal map coordinates.
 // Keep all parts in that frame; re-centering the shell breaks the cabin alignment.
 layout.add(deck,hull);layout.position.copy(seat).negate();
 bridge.rotation.y=heading;bridge.add(layout);root.add(bridge);
 root.updateMatrixWorld(true);
 // Remove the printed counter: the new display draws its own readouts.
 const counter=deck.getObjectByName("PlaneCounter");
 if(counter)counter.visible=false;
 const nav=createDeckNavigation(root);
 nav.register(deck);
 // The original floor is a glTF multi-material group; cover its actual meshes.
 const hangarFloor=hull.getObjectByName("SM_BigShip_HangarFlor");
 if(hangarFloor)nav.register(hangarFloor);
 const originFloor=nav.floorAt(0,0,-1.62,1.08,.64)??-1.54;
 nav.registerSolids(bridgeConsoleFootprints(deck,root));
 const pilot=createBridgePilot(root,loader),jump=makeDeckJump();
 const head=new T.Vector3(),ceiling=new T.Vector3();
 const rooms=[],lift=makeDefenderLift(nav);
 const hb=bounds(hull),chaseCenter=hb.getCenter(new T.Vector3()),hs=hb.getSize(new T.Vector3());
 // One pose and one transform for the whole vessel; only the camera changes.
 const nozzles=findDefenderNozzles(hull,root);
 const cockpitFill=new T.PointLight(0x9ec8ff,27,15,2);cockpitFill.position.set(0,2.1,-2);bridge.add(cockpitFill);
 function pose(x=0,y=originFloor,z=0,yaw=0){
  return {x,y,eye:y+pilotEyeHeight,z,yaw,pitch:0,speed:0,vx:0,vz:0,running:false,jumpY:0,jumpPhase:null};
 }
 const walk=pose();
 let hangarShuttle=null,hangarLaunch=null;
 function stations(){
  return getDeckStops(nav,originFloor).filter(s=>
   s.id==="aft"?rooms.some(room=>room.name.includes("forward")):
   s.id==="crew"?rooms.some(room=>room.name.includes("crew")):
   ["hangar","engineering","lower"].includes(s.id)?rooms.some(room=>room.name.includes("-lower.")):true);
 }
 return {root,bridge,hull,chaseCenter,heading,hullSpan:Math.max(hs.x,hs.y,hs.z),walk,nozzles,pilot,cameraClearance:nav.cameraClearance,
  addInterior(scene,name){
   layout.add(scene);nav.register(scene);lift.mount(scene);
   if(name.includes("-lower."))lift.lowerReady();
   // Keep the five sections in one physical coordinate system while avoiding
   // rendering distant rooms with no line of sight from the current deck.
   const inv=root.matrixWorld.clone().invert();
   const localBounds=new T.Box3();
   scene.traverse(m=>{if(m.isMesh&&m.geometry.boundingBox)
    localBounds.union(m.geometry.boundingBox.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inv,m.matrixWorld)));
   });
   rooms.push({scene,name,bounds:localBounds});scene.visible=false;
   if(name==="defender-interior-lower.glb")void loadDefenderShuttle(scene,loader).then(model=>{
    hangarShuttle=model;
    if(model){layout.attach(model.object);model.object.visible=false;}
    hangarLaunch=createHangarLaunch(model,hull,scene);
    if(model&&hangarLaunch){
     model.object.updateWorldMatrix(true,true);
     const inv=root.matrixWorld.clone().invert();
     const b=new T.Box3(),m=new T.Matrix4();
     model.object.traverse(o=>{
      if(!o.isMesh)return;
      if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
      b.union(o.geometry.boundingBox.clone().applyMatrix4(m.multiplyMatrices(inv,o.matrixWorld)));
     });
     nav.registerSolids([{name:"Navetta",polygon:[[b.min.x,b.min.z],[b.max.x,b.min.z],[b.max.x,b.max.z],[b.min.x,b.max.z]],
      minY:b.min.y-.65,maxY:b.max.y,enabled:()=>hangarLaunch.state().phase==="parked"}]);
    }
   });
  },
  showInterior(show,focus=walk,launching=false){
   if(hangarShuttle)hangarShuttle.object.visible=launching||(show&&walk.y< -6&&walk.y> -14&&walk.z> -14&&walk.z<38);
   for(const room of rooms){
    const {min,max}=room.bounds;
    room.scene.visible=show&&focus.x>=min.x-16&&focus.x<=max.x+16&&focus.z>=min.z-20&&focus.z<=max.z+20&&
     focus.y>=min.y-10&&focus.y<=max.y+10;
   }
  },
  // A read-only camera visit to the actual bridge. Restore render visibility even on failure.
  withGuideInterior(draw){
   const preview=pose();const pilotHost=root.getObjectByName("BluePilotOnDeck");
   const changed=[...rooms.map(room=>room.scene),hangarShuttle?.object,pilotHost].filter(Boolean).map(o=>[o,o.visible]);
   try{this.showInterior(true,preview,false);if(pilotHost)pilotHost.visible=false;return draw(preview);}
   finally{for(const [o,visible] of changed)o.visible=visible;}
  },
  interiorState(){return {...nav.state(),sections:rooms.map(x=>x.name)};},
  canSit:()=>canSitAtBridge(walk,originFloor),
  deckStops:stations,
  deckFloor:(x,y,z,range)=>nav.mapFloor(x,y,z,range),
  deckStructure:nav.mapStructure,
  deckPlanInputs:()=>({floorAt:nav.floorAt,deckStructure:nav.mapStructure,revision:rooms.length,sections:rooms.map(x=>x.name)}),
  interactLift:()=>lift.interact(walk),
  liftPrompt:()=>lift.prompt(walk),
  liftState:lift.state,
  shuttleState:()=>hangarShuttle?{...hangarShuttle.debug(),launchReady:Boolean(hangarLaunch)}:null,
  shuttleForFlight:()=>{hangarLaunch?.restoreVisual();return hangarShuttle?.object??null;},
  launchEffects:(dt,height,reduced)=>hangarLaunch?.renderEffects(dt,height,reduced),
  launchReturnToggle:()=>hangarLaunch?.toggleReturn()??false,
  launchReturnStep:dt=>hangarLaunch?.guideStep(dt)??false,
  launchRecover:handoff=>hangarLaunch?.recover(handoff)??false,
  launchCanRecover:()=>hangarLaunch?.canRecover()??false,
  launchCapture:()=>hangarLaunch?.capture(root)??null,
  launchState:()=>hangarLaunch?.state()??null,
  launchNear:()=>hangarLaunch?.near(walk)??false,
  launchStart:()=>hangarLaunch?.near(walk)&&hangarLaunch.begin(),
  launchReset:()=>hangarLaunch?.reset(),
  launchAdvance:(dt,reduced)=>hangarLaunch?.advance(dt,reduced),
  launchView:(aim,external,zoom,pullback)=>hangarLaunch?.view(root,aim,external,zoom,pullback)??null,
  launchPilot:(direction,keys,dt)=>hangarLaunch?.pilot(root,direction,keys,dt),
  travel(id){
   const destination=stations().find(s=>s.id===id);
   if(!destination||walk.jumpY>.06||lift.state().passenger)return false;
   pilot.reset();jump.reset();
   Object.assign(walk,pose(destination.x,destination.y,destination.z,destination.yaw));
   return true;
  },
  reset(){pilot.reset();jump.reset();Object.assign(walk,pose());},
  step(keys,dt){
   // Match the flight camera: a rightward input looks toward local +X.
   walk.yaw-=keys.lookX*.85+keys.turn*dt*1.65;
   walk.pitch=T.MathUtils.clamp(walk.pitch+keys.lookY*.85+keys.tilt*dt*1.2,-1.05,1.05);
   const x=keys.side,z=-keys.ahead,n=Math.max(1,Math.hypot(x,z));
   const c=Math.cos(walk.yaw),s=Math.sin(walk.yaw);
   const speed=keys.run?deckRunSpeed:deckWalkSpeed;
   const dx=(x*c+z*s)*dt*speed/n,dz=(-x*s+z*c)*dt*speed/n;
   const px=walk.x,pz=walk.z;
   const riding=lift.tick(walk,dt);
   if(!riding)nav.move(walk,dx,dz,dt);
   walk.vx=dt>0?(walk.x-px)/dt:0;walk.vz=dt>0?(walk.z-pz)/dt:0;
   walk.speed=Math.hypot(walk.vx,walk.vz);walk.running=Boolean(keys.run&&walk.speed>deckWalkSpeed+.2);
   let clearance=Infinity;
   if(!riding&&(keys.jump||walk.jumpY>0)){
    head.set(walk.x,walk.y+pilotHeight-.03,walk.z);ceiling.copy(head).y+=.69;
    clearance=nav.cameraClearance(head,ceiling);
   }
   Object.assign(walk,jump.update(dt,Boolean(keys.jump&&!riding),clearance));
   walk.eye=T.MathUtils.lerp(walk.eye,walk.y+walk.jumpY+pilotEyeHeight,1-Math.exp(-dt*15));
  }};
}
