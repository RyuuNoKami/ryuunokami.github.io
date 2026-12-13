import * as T from "three";

// EBP_elevator1 and its moving platform, rails and lighting are the
// authored meshes. Keep the shaft and its two doorways fixed.
export function makeDefenderLift(nav){
 let cabin=null,entry=null,home=null,top=null,bottom=null,dock="bridge",ride=null,lowerAvailable=false;
 const shaftRadius=2.72,insideRadius=2.48,callRadius=4.25;
 const yFor=id=>id==="bridge"?top:bottom;
 function place(y){
  entry.y=y;
  const offset=y-top;entry.offset.y=offset;
  cabin.position.copy(home);cabin.position.y+=offset;
  cabin.updateMatrixWorld(true);
 }
 function mount(scene){
  if(cabin)return;
  const node=scene.getObjectByName("EBP_elevator1");if(!node)return;
  const moving=nav.registerLift(node);
  if(!moving)return;
  cabin=node;entry=moving;home=node.position.clone();
  top=nav.floorAt(entry.center.x,entry.center.z,entry.center.y,.22,.22)??entry.center.y+.08;
  // Floor at the lower authored doorway, a 7.75 m trip
  // from the upper cabin floor. The small sill remains traversable.
  bottom=top-7.75;
  place(top);
  entry.canCross=(before,x,z,nextY)=>{
   if(ride?.passenger)return false;
   if(dock&&Math.abs(nextY-yFor(dock))<.55)return true;
   const atStop=Math.abs(nextY-top)<1||Math.abs(nextY-bottom)<1;
   if(!atStop)return true;
   const r=Math.hypot(x-entry.center.x,z-entry.center.z),old=distance(before);
   return r>=shaftRadius-.05||r>old+.0001;
  };
 }
 function distance(walk){return Math.hypot(walk.x-entry.center.x,walk.z-entry.center.z);}
 function nearby(walk){
  if(!entry||distance(walk)>callRadius)return null;
  if(Math.abs(walk.y-top)<.64)return "bridge";
  if(Math.abs(walk.y-bottom)<.64)return "hangar";
  return null;
 }
 function prompt(walk){
  if(!entry||!lowerAvailable)return null;
  if(ride?.passenger)return "moving";
  const level=nearby(walk);if(!level)return null;
  if(ride)return "moving";
  if(level!==dock)return "call";
  if(distance(walk)>insideRadius)return "board";
  return dock==="bridge"?"hangar":"bridge";
 }
 function interact(walk){
  if(!entry||!lowerAvailable||ride||walk.jumpY>.06)return false;
  const level=nearby(walk);if(!level)return false;
  const onboard=level===dock&&distance(walk)<=insideRadius;
  if(!onboard&&level===dock)return false;
  const to=onboard?(dock==="bridge"?"hangar":"bridge"):level;
  const floorOffset=onboard?walk.y-entry.y:0;
  // A passenger is carried at the exact local X/Z where they boarded.
  ride={from:entry.y,to,progress:0,passenger:onboard,floorOffset};dock=null;
  return true;
 }
 function tick(walk,dt){
  if(!ride)return false;
  const current=ride,fraction=Math.min(1,current.progress+Math.max(0,dt)/4.3);
  current.progress=fraction;
  const k=T.MathUtils.smootherstep(fraction,0,1);
  const old=walk.y,y=T.MathUtils.lerp(current.from,yFor(current.to),k);
  place(y);
  if(current.passenger){
   walk.y=y+current.floorOffset;
   walk.eye+=walk.y-old;
  }
  if(fraction===1){dock=current.to;ride=null;}
  return current.passenger;
 }
 return {mount,lowerReady:()=>{lowerAvailable=true;},interact,tick,prompt,state:()=>({ready:Boolean(entry)&&lowerAvailable,moving:Boolean(ride),dock:entry?dock:null,
  passenger:Boolean(ride?.passenger),x:entry?.center.x,z:entry?.center.z,y:entry?.y,top,bottom,
  target:ride?.to??null})};
}
