import * as T from "three";
import { pilotHeight,pilotRadius } from "../characters/pilot-size.js";
import { distanceToFootprint } from "./deck-fixtures.js";

// Ship-local piecewise triangular navigation surface. Static geometry never
// follows the solar-system camera; only the vessel root moves in world space.
export function createDeckNavigation(root){
 const bins=new Map(),cell=2.4,doors=[],solids=[],floors=[],walls=[],lifts=[],radius=pilotRadius;
 let blockedBy=null;
 const mat=new T.MeshBasicMaterial({side:T.DoubleSide});
 const ray=new T.Raycaster(),origin=new T.Vector3(),down=new T.Vector3(0,-1,0),dir=new T.Vector3();
 const normalMatrix=new T.Matrix3(),normal=new T.Vector3(),boxRay=new T.Ray();
 const proxy=new T.Mesh(undefined,mat);
 function key(x,z){return Math.floor(x/cell)+":"+Math.floor(z/cell);}
 function record(mesh,inverse){
  mesh.geometry.computeBoundingBox();
  const matrix=new T.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);
  const box=mesh.geometry.boundingBox.clone().applyMatrix4(matrix);
  return {mesh,matrix,box};
 }
 function register(scene,{only}={}){
  root.updateWorldMatrix(true,true);const inverse=root.matrixWorld.clone().invert();
  const leaves=new Set();
  const lift=scene.getObjectByName("EBP_elevator1");
  if(!only&&lift)lift.traverse(mesh=>{if(mesh.isMesh)leaves.add(mesh);});
  if(!only)scene.traverse(node=>{
   if(!/^BP_Doors(?:\d+)?$/i.test(node.name))return;
   const models=[];
   node.traverse(part=>{
    const i=["SM_CoridorDoorLeft","SM_CoridorDoorRight"].indexOf(part.userData.name||part.name);
    if(i>=0&&!models[i])models[i]=part;
   });
   if(!models[0]||!models[1])return;
   const center=node.localToWorld(new T.Vector3()).applyMatrix4(inverse);
   const parts=models.map((leaf,i)=>{
    const original=leaf.position.clone();
    const parent=inverse.clone().multiply(leaf.parent.matrixWorld);
    const entries=[];
    leaf.traverse(m=>{if(m.isMesh){leaves.add(m);entries.push(record(m,inverse));}});
    return {leaf,original,parent,entries,delta:new T.Vector3()};
   });
   if(parts.some(p=>!p.entries.length))return;
   doors.push({name:node.name,center,parts,opened:0});
  });
  scene.traverse(mesh=>{
   if(!mesh.isMesh||!mesh.geometry.attributes.position||leaves.has(mesh)||!mesh.visible||
    (only&&!only(mesh)))return;
   if(/PlaneCounter|Decal|Trigger|Vertex|^Sky/i.test(mesh.name))return;
   const entry=record(mesh,inverse),{min,max}=entry.box;
   if(entry.box.isEmpty())return;
   if(/floor|stairs?|platform|walkway|ramp/i.test(mesh.userData.name||mesh.name)&&max.y-min.y<3.6)
    floors.push([min.x,min.z,max.x,max.z,min.y,max.y]);
   if(/wall|partition|handrail|doorway/i.test(mesh.userData.name||mesh.name)&&max.y-min.y>.38&&
      Math.min(max.x-min.x,max.z-min.z)<1.02&&Math.max(max.x-min.x,max.z-min.z)>.4)
    walls.push([min.x,min.z,max.x,max.z,min.y,max.y]);
   for(let x=Math.floor(min.x/cell);x<=Math.floor(max.x/cell);x++)
    for(let z=Math.floor(min.z/cell);z<=Math.floor(max.z/cell);z++){
     const id=x+":"+z;
     if(!bins.has(id))bins.set(id,[]);
     bins.get(id).push(entry);
    }
  });
 }
 function stepDoors(x,y,z,dt){
  for(const d of doors){
   const b=d.center,near=Math.abs(y-b.y)<.64&&Math.hypot(x-b.x,z-b.z)<(d.opened>.1?2.45:2.08);
   const target=Number(near),amount=T.MathUtils.clamp(d.opened+(near?1:-1)*dt*(near?2.65:1.75),0,1);
   if(amount===d.opened&&amount===target)continue;
   d.opened=amount;
   const eased=T.MathUtils.smoothstep(amount,0,1);
   for(const [i,p] of d.parts.entries()){
    p.leaf.position.copy(p.original);p.leaf.position.x+=(i===0?-1:1)*.92*eased;
    p.delta.setFromMatrixPosition(p.parent);
    p.delta.negate().add(new T.Vector3((i===0?-1:1)*.92*eased,0,0).applyMatrix4(p.parent));
   }
  }
 }
 const shiftedBox=new T.Box3(),shiftedMatrix=new T.Matrix4();
 function hits(entries,max,callback,offset){
  boxRay.copy(ray.ray);ray.far=max;
  for(const entry of entries){
   const b=offset?shiftedBox.copy(entry.box).translate(offset):entry.box;
   if(!boxRay.intersectsBox(b))continue;
   proxy.geometry=entry.mesh.geometry;
   proxy.matrixWorld=offset?shiftedMatrix.copy(entry.matrix).setPosition(
    normal.setFromMatrixPosition(entry.matrix).add(offset)):entry.matrix;
   const result=[];
   proxy.raycast(ray,result);
   for(const hit of result)if(callback(hit,normalMatrix.getNormalMatrix(proxy.matrixWorld),entry))return true;
  }
  return false;
 }
 function registerLift(cabin){
  root.updateWorldMatrix(true,true);
  const inverse=root.matrixWorld.clone().invert();
  const center=cabin.localToWorld(new T.Vector3()).applyMatrix4(inverse);
  const entries=[];
  cabin.traverse(mesh=>{if(mesh.isMesh&&mesh.geometry.attributes.position)entries.push(record(mesh,inverse));});
  if(!entries.length)return null;
  const entry={center,entries,offset:new T.Vector3(),y:center.y,canCross:()=>true};
  lifts.push(entry);
  return entry;
 }
 function floorAt(x,z,from,up=.42,drop=.44){
  origin.set(x,from+up,z);ray.set(origin,down);
  let y=null;
  const accept=(hit,m)=>{
   if(!hit.face||Math.abs(normal.copy(hit.face.normal).applyNormalMatrix(m).y)<.62)return false;
   if(y===null||hit.point.y>y)y=hit.point.y;
   return false;
  };
  hits(bins.get(key(x,z))||[],up+drop,accept);
  for(const lift of lifts)hits(lift.entries,up+drop,accept,lift.offset);
  return y;
 }
 function canMove(old,x,z,y){
  const dx=x-old.x,dz=z-old.z,length=Math.hypot(dx,dz);
  if(!length)return true;
  for(const lift of lifts)if(!lift.canCross(old,x,z,y)){blockedBy="lift-guard";return false;}
  for(const fixture of solids){
   if(fixture.enabled&&!fixture.enabled())continue;
   const foot=Math.min(old.y,y);
   if(foot+.08>=fixture.maxY||foot+pilotHeight<=fixture.minY)continue;
   const gap=distanceToFootprint(x,z,fixture.polygon);
   if(gap<radius&&gap<distanceToFootprint(old.x,old.z,fixture.polygon)-1e-5){blockedBy=fixture.name;return false;}
  }
  dir.set(dx/length,0,dz/length);
  const cx=x+radius*dir.x,cz=z+radius*dir.z;
  const entries=new Set([...(bins.get(key(old.x,old.z))||[]),...(bins.get(key(x,z))||[]),...(bins.get(key(cx,cz))||[])]);
  const wall=(hit,m,entry)=>{
   const blocked=hit.face&&Math.abs(normal.copy(hit.face.normal).applyNormalMatrix(m).y)<.65;
   if(blocked)blockedBy=entry.mesh.name;
   return blocked;
  };
  for(const height of [.45,.89,1.52])for(const side of [-.69,0,.69]){
   const offset=side*radius;
   origin.set(old.x-dir.z*offset,Math.max(old.y,y)+height,old.z+dir.x*offset);
   ray.set(origin,dir);
   if(hits(entries,length+radius,wall))return false;
   for(const lift of lifts)if(hits(lift.entries,length+radius,wall,lift.offset))return false;
   for(const d of doors){
    if(Math.hypot(old.x-d.center.x,old.z-d.center.z)>3.6||Math.abs(old.y-d.center.y)>1.2)continue;
    for(const p of d.parts)if(hits(p.entries,length+radius,wall,p.delta))return false;
   }
  }
  return true;
 }
 function move(walk,dx,dz,dt){
  stepDoors(walk.x,walk.y,walk.z,dt);
  const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.085));dx/=n;dz/=n;
  for(let i=0;i<n;i++){
   for(const [a,b] of [[dx,dz],[dx,0],[0,dz]]){
    if(!a&&!b)continue;
    const x=walk.x+a,z=walk.z+b,span=Math.hypot(a,b);
    let y=floorAt(x,z,walk.y);
    // A boot can straddle narrow seams between Unreal's modular panels.
    // Probe ahead by one boot radius, never over a larger gap.
    if(y===null)y=floorAt(x+a/span*radius,z+b/span*radius,walk.y);

    if(y===null){blockedBy="floor";continue;}
    if(!canMove(walk,x,z,y))continue;
    blockedBy=null;
    Object.assign(walk,{x,y,z});break;
   }
  }
 }
 function cameraClearance(from,to){
  dir.subVectors(to,from);const length=dir.length();
  if(!length)return 0;
  dir.divideScalar(length);ray.set(from,dir);const entries=new Set();
  for(let i=0,steps=Math.ceil(length/.40);i<=steps;i++){
   const distance=length*i/steps;
   for(const e of bins.get(key(from.x+dir.x*distance,from.z+dir.z*distance))||[])entries.add(e);
  }
  let clearance=length;
  const nearest=hit=>{clearance=Math.min(clearance,hit.distance-.12);return false;};
  hits(entries,length,nearest);
  for(const lift of lifts)hits(lift.entries,length,nearest,lift.offset);
  for(const d of doors){
   if(Math.hypot(from.x-d.center.x,from.z-d.center.z)>length+2||Math.abs(from.y-d.center.y)>3.8)continue;
   for(const p of d.parts)hits(p.entries,length,nearest,p.delta);
  }
  return Math.max(0,clearance);
 }
 // Validate a full standing footprint at the target, not merely a ray on any floor.
 function safeStandingPoint(x,y,z){
  const from=new T.Vector3(),to=new T.Vector3();
  for(let i=0;i<8;i++){
   const a=i*Math.PI/4,u=x+Math.sin(a)*radius,v=z+Math.cos(a)*radius;
   const support=floorAt(u,v,y,.15,.15);
   if(!Number.isFinite(support)||Math.abs(y-support)>.12)return false;
   from.set(u,y+.19,v);to.set(u,y+pilotHeight+.12,v);
   if(cameraClearance(from,to)<from.distanceTo(to)-.12)return false;
   if(!canMove({x,y,z},u,v,y))return false;
  }
  return true;
 }
 function mapFloor(x,y,z,range){
  return floors.filter(([x0,z0,x1,z1,y0,y1])=>x1>=x-range&&x0<=x+range&&z1>=z-range&&z0<=z+range&&y1>=y-.8&&y0<=y+.24);
 }
 function mapStructure(x,y,z,range){
  return {
   walls:walls.filter(([x0,z0,x1,z1,y0,y1])=>x1>=x-range&&x0<=x+range&&z1>=z-range&&z0<=z+range&&y1>=y+.23&&y0<=y+1.1),
   fixtures:solids.filter(o=>o.maxY>y+.14&&o.minY<y+1.4).map(o=>o.polygon),
   doors:doors.filter(o=>Math.abs(o.center.y-y)<.75&&Math.hypot(o.center.x-x,o.center.z-z)<range).map(o=>[o.center.x,o.center.z]),
  };
 }
 return {register,registerLift,floorAt,safeStandingPoint,move,mapFloor,mapStructure,registerSolids:rows=>solids.push(...rows),cameraClearance,state:()=>({cells:bins.size,blockedBy,fixtures:solids.filter(f=>!f.enabled||f.enabled()).map(f=>f.name),doors:doors.map(d=>({name:d.name,x:d.center.x,y:d.center.y,z:d.center.z,open:d.opened}))})};
}
