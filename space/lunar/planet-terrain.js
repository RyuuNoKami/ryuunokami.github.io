import * as T from "three";
import { elevationSampler,readU16LE } from "./surface-data.js";

const rad=Math.PI/180, steps=16;
export function direction(lat,lon,out=new T.Vector3()){
 const a=lat*rad,b=lon*rad,c=Math.cos(a);
 return out.set(c*Math.cos(b),Math.sin(a),-c*Math.sin(b));
}

export async function makePlanetTerrain(spec,{heightURL,colorURL,maxLevel=4}){
 const [response,texture]=await Promise.all([fetch(heightURL),new T.TextureLoader().loadAsync(colorURL)]);
 if(!response.ok)throw new Error("Mappa delle quote non disponibile");
 const elevation=elevationSampler(spec,readU16LE(await response.arrayBuffer(),spec.width,spec.height));
 const radius=spec.referenceRadiusKm,root=new T.Group();
 texture.colorSpace=T.SRGBColorSpace;texture.wrapS=T.RepeatWrapping;texture.anisotropy=4;
 const material=new T.MeshStandardMaterial({map:texture,roughness:1});
 const tiles=new Map(),raycast=new T.Raycaster(),inward=new T.Vector3(),radial=new T.Vector3();
 let activeMeshes=[];
 const normal=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),d=new T.Vector3();
 const position=(lat,lon,out)=>direction(lat,lon,out).multiplyScalar(radius+elevation(lat,lon));
 const specs=[];
 for(let y=0;y<4;y++)for(let x=0;x<8;x++)specs.push([90-y*45,-180+x*45,45,0]);
 function make(north,west,span,level){
  const xyz=[],normals=[],uv=[],indices=[];
  const surface=(lat,lon,drop=0)=>{
   const p=direction(lat,lon);
   const r=radius+elevation(lat,lon)-drop;
   // Match lighting across different tile resolutions by sampling the same DEM.
   if(Math.abs(lat)>89.85)normal.copy(p);
   else{
    a.copy(position(lat,lon-.125,a));b.copy(position(lat,lon+.125,b));
    c.copy(position(lat-.125,lon,c));d.copy(position(lat+.125,lon,d));
    normal.crossVectors(b.sub(a),d.sub(c)).normalize();
   }
   xyz.push(p.x*r,p.y*r,p.z*r); normals.push(normal.x,normal.y,normal.z);
   uv.push((lon+180)/360,(lat+90)/180);
  };
  for(let y=0;y<=steps;y++)for(let x=0;x<=steps;x++)surface(north-span*y/steps,west+span*x/steps);
  for(let y=0;y<steps;y++)for(let x=0;x<steps;x++){
   const k=y*(steps+1)+x,down=k+steps+1;indices.push(k,down,k+1,k+1,down,down+1);
  }
  const last=steps*(steps+1),drop=Math.max(.045,span*.035);
  const borders=[
   Array.from({length:steps+1},(_,x)=>x),
   Array.from({length:steps+1},(_,y)=>y*(steps+1)+steps),
   Array.from({length:steps+1},(_,x)=>last+steps-x),
   Array.from({length:steps+1},(_,y)=>(steps-y)*(steps+1)),
  ];
  for(const border of borders){
   const start=xyz.length/3;
   for(const i of border)surface(north-span*Math.floor(i/(steps+1))/steps,west+span*(i%(steps+1))/steps,drop);
   for(let i=0;i<steps;i++)indices.push(border[i],border[i+1],start+i,border[i+1],start+i+1,start+i);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(xyz,3));
  geometry.setAttribute("normal",new T.Float32BufferAttribute(normals,3));
  geometry.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);geometry.computeBoundingSphere();
  const mesh=new T.Mesh(geometry,material);
  mesh.userData.level=level;root.add(mesh);return mesh;
 }
 function update(lat,lon,altitude){
  const target=direction(lat,lon),visible=new Set();
  for(const tile of tiles.values())tile.visible=false;
  let max=0;
  function visit(north,west,span,level){
   const mid=direction(north-span/2,west+span/2);
   const angular=Math.acos(T.MathUtils.clamp(mid.dot(target),-1,1))/rad;
   if(level<maxLevel&&altitude<radius*span*rad*1.08&&angular<span*.93+1.2){
    const h=span/2;
    visit(north,west,h,level+1);visit(north,west+h,h,level+1);
    visit(north-h,west,h,level+1);visit(north-h,west+h,h,level+1);return;
   }
   const key=north+":"+west+":"+level;
   if(!tiles.has(key))tiles.set(key,make(north,west,span,level));
   tiles.get(key).visible=true;visible.add(key);max=Math.max(max,level);
  }
  for(const x of specs)visit(...x);
  if(tiles.size>190)for(const [key,tile] of tiles)if(!visible.has(key)){
   root.remove(tile);tile.geometry.dispose();tiles.delete(key);
  }
  activeMeshes=Array.from(visible,key=>tiles.get(key));
  root.updateMatrixWorld(true);
  return {count:visible.size,level:max};
 }
 function groundRadius(lat,lon){
  direction(T.MathUtils.clamp(lat,-89.999999,89.999999),lon,radial);
  raycast.set(radial.clone().multiplyScalar(radius*1.1).add(root.position),inward.copy(radial).negate());
  const hit=raycast.intersectObjects(activeMeshes,false)[0];
  return {km:hit?hit.point.sub(root.position).length():radius+elevation(lat,lon),hit:Boolean(hit)};
 }
 return {root,elevation,update,groundRadius};
}
