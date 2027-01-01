import * as T from "three";
import { makePlanet } from "./unity-assets.js";
import { chartDistance,ringSpecs } from "./solar-catalog.js";
const texs=new Map();
const sphereShader=(color)=>{
 if(texs.has(color))return texs.get(color);
 const canvas=document.createElement("canvas");canvas.width=512;canvas.height=256;
 const cx=canvas.getContext("2d");const im=cx.createImageData(512,256),c=new T.Color(color).convertLinearToSRGB();
 let seed=color;
 const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const craters=Array.from({length:155},()=>[rand()*512,rand()*256,2+rand()**3*25,rand()*.28]);
 const rows=Array.from({length:256},(_,y)=>craters.filter(([,cy,r])=>Math.abs(y-cy)<=r*1.17));
 for(let y=0;y<256;y++)for(let x=0;x<512;x++){
  let b=.76+rand()*.16+.06*Math.sin(x*.04+y*.064)+.05*Math.cos(x*.17-y*.1);
  for(const [a,d,r,h] of rows[y]){
   const dx=Math.abs(x-a),l=Math.hypot(Math.min(dx,512-dx),y-d)/r;
   if(l<1)b-=h*(1-l*.4);else if(l<1.17)b+=h*.54;
  }
  const i=(y*512+x)*4;im.data.set([b*c.r*255,b*c.g*255,b*c.b*255,255],i);
 }
 cx.putImageData(im,0,0);const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;texs.set(color,t);return t;
};
const ringMaps=new Map();
function makeRings(body,segments){
 const group=new T.Group();if(!body.axes)group.rotation.z=body.tilt*Math.PI/180;
 const r=body.radiusKm,key=body.name;
 if(!ringMaps.has(key)){
  const canvas=document.createElement("canvas");canvas.width=1024;canvas.height=1;
  const ctx=canvas.getContext("2d"),im=ctx.createImageData(1024,1);
  const min=segments[0][0],max=segments.at(-1)[1];
  for(let i=0;i<1024;i++){
   const k=min+(max-min)*i/1023,range=segments.find(([a,b])=>k>=a&&k<=b);
   const shift=Math.sin(i*.22)*13+Math.sin(i*.53)*9+Math.sin(i*.075)*12;
   im.data.set([215+shift,187+shift,150+shift,range?(range[2]*(.66+.23*Math.sin(i*.13)**2+.09*Math.sin(i*.81))*255):0],i*4);
  }
  ctx.putImageData(im,0,0);const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  ringMaps.set(key,texture);
 }
 const min=segments[0][0]/r*body.radius,max=segments.at(-1)[1]/r*body.radius;
 const geometry=new T.RingGeometry(min,max,160,1);
 const pos=geometry.attributes.position,uv=geometry.attributes.uv;
 for(let i=0;i<pos.count;i++)uv.setXY(i,(Math.hypot(pos.getX(i),pos.getY(i))-min)/(max-min),.5);
 const rings=new T.Mesh(geometry,new T.MeshBasicMaterial({map:ringMaps.get(key),side:T.DoubleSide,transparent:true,depthWrite:false,alphaTest:.025}));
 rings.rotation.x=-Math.PI/2;group.add(rings);return group;
}
function probe(body){
 const group=new T.Group(),metal=new T.MeshStandardMaterial({color:0xb8c1c5,roughness:.5,metalness:.48}),
 gold=new T.MeshStandardMaterial({color:0xceab58,roughness:.48,metalness:.32}),
 blue=new T.MeshStandardMaterial({color:0x3268a3,metalness:.4,roughness:.51});
 const part=(geo,mat,x=0,y=0,z=0)=>{const mesh=new T.Mesh(geo,mat);mesh.position.set(x,y,z);group.add(mesh);return mesh;};
 part(new T.BoxGeometry(.83,.48,.72),gold);
 if(body.name==="Europa Clipper"){
  for(const side of [-1,1])for(let i=0;i<3;i++)part(new T.BoxGeometry(.58,.066,.70),blue,side*(.66+i*.62));
  part(new T.CylinderGeometry(.31,.38,.16,24),metal,0,.4);
 }else{
  const dish=part(new T.SphereGeometry(.65,32,14,0,2*Math.PI,0,Math.PI*.40),new T.MeshStandardMaterial({color:0xdae0df,side:T.DoubleSide,roughness:.68}),0,.18);
  dish.rotation.x=Math.PI;
  part(new T.CylinderGeometry(.025,.025,.66,9),metal,0,.49);
  const boom=part(new T.CylinderGeometry(.027,.027,1.45,9),metal,body.name==="New Horizons"?.67:.88,-.08);
  boom.rotation.z=Math.PI/2;
 }
 group.scale.setScalar(body.radius);return group;
}
function irregular(body){
 const isComet=body.group==="Cometa";
 const geometry=new T.IcosahedronGeometry(body.radius,4),p=geometry.attributes.position;
 for(let j=0;j<p.count;j++){
  const x=p.getX(j)/body.radius,y=p.getY(j)/body.radius,z=p.getZ(j)/body.radius;
  const v=1+.14*Math.sin(x*5+z*2)*Math.cos(y*5)+.07*Math.cos(13*z+y*4);
  p.setXYZ(j,p.getX(j)*v*(isComet?1.26:1),p.getY(j)*v*.78,p.getZ(j)*v*.9);
 }
 geometry.computeVertexNormals();
 return new T.Mesh(geometry,new T.MeshStandardMaterial({color:body.color,roughness:.95,flatShading:false}));
}
const mappedGlobe=new Map();
const surfaceURL={
 earth:new URL("../../experiments/terra-luna/earth.jpg",import.meta.url),
 moon:new URL("../assets/lunar/lroc.jpg",import.meta.url)
};
const orientationMatrix=new T.Matrix4(),axisX=new T.Vector3(),axisY=new T.Vector3(),axisZ=new T.Vector3();
export function setBodyAttitude(unit,axes,spin=0){
 if(!axes){unit.spin.rotation.y=spin;return;}
 orientationMatrix.makeBasis(axisX.fromArray(axes[0]),axisY.fromArray(axes[1]),axisZ.fromArray(axes[2]));
 unit.world.quaternion.setFromRotationMatrix(orientationMatrix);
 unit.spin.rotation.y=0;
}
export function makeCatalogObject(asset,body,{tails=false}={}){
 let world,spin;
 if(body.axes&&surfaceURL[body.id]){
  world=new T.Group();spin=new T.Group();world.add(spin);
  if(!mappedGlobe.has(body.id)){
   const tex=new T.TextureLoader().load(surfaceURL[body.id].href);
   tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;mappedGlobe.set(body.id,tex);
  }
  const mesh=new T.Mesh(new T.SphereGeometry(body.radius,72,48),
   new T.MeshStandardMaterial({map:mappedGlobe.get(body.id),roughness:.96}));
  if(body.id==="earth")mesh.scale.set(6378.137/6371,6356.752/6371,6378.137/6371);
  spin.add(mesh);
 }else if(body.mesh){
  ({world,spin}=makePlanet(asset,body.axes?{...body,tilt:0}:body,{rings:false}));
 }else{
  world=new T.Group();spin=new T.Group();world.add(spin);
  if(body.group==="Sonda")spin.add(probe(body));
  else if(body.group==="Asteroide"||body.group==="Cometa"){spin.add(irregular(body));}
  else{
   const mesh=new T.Mesh(new T.SphereGeometry(body.radius,40,26),new T.MeshStandardMaterial({map:sphereShader(body.color),roughness:.97}));
   if(body.name==="Haumea")mesh.scale.set(.98,.60,.84);
   spin.add(mesh);
  }
 }
 if(ringSpecs[body.name])world.add(makeRings(body,ringSpecs[body.name]));
 if(tails&&body.group==="Cometa"){
  const arr=new Float32Array(540);
  for(let i=0;i<arr.length;i+=3){const j=i/arr.length,t=j*j*body.radius*9;const k=body.radius*j*.78;
   arr.set([t,Math.cos(i*8.21)*k,Math.sin(i*1.72)*k],i);}
  const g=new T.BufferGeometry();g.setAttribute("position",new T.BufferAttribute(arr,3));
  world.add(new T.Points(g,new T.PointsMaterial({color:0x8ddaff,size:.19,transparent:true,opacity:.45,depthWrite:false})));
 }
 const result={world,spin,tail:world.children.find(child=>child.isPoints)};
 setBodyAttitude(result,body.axes,body.rotation);return result;
}
const antiSolar=new T.Vector3(),tailAxis=new T.Vector3(1,0,0),parentInverse=new T.Quaternion();
export function setCometTail(unit,heliocentric){
 if(!unit.tail)return;
 antiSolar.fromArray(heliocentric).normalize().applyQuaternion(parentInverse.copy(unit.world.quaternion).invert());
 unit.tail.quaternion.setFromUnitVectors(tailAxis,antiSolar);
}
export function beltLayer(start,end,color,{count=2600,size=.27,distance=chartDistance}={}){
 const positions=new Float32Array(count*3),rates=new Float32Array(count);
 let seed=12717;
 const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(let i=0;i<count;i++){
  const au=start+(end-start)*rand(),r=distance(au),a=rand()*Math.PI*2;
  rates[i]=2*Math.PI/(365.256*au**1.5);
  positions.set([Math.cos(a)*r,(rand()-.5)*Math.max(1.6,r*.037),Math.sin(a)*r],i*3);
 }
 const g=new T.BufferGeometry();g.setAttribute("position",new T.BufferAttribute(positions,3));
 g.setAttribute("orbitRate",new T.BufferAttribute(rates,1));
 const days={value:0},material=new T.PointsMaterial({color,size,opacity:.50,transparent:true,depthWrite:false});
 material.onBeforeCompile=shader=>{
  shader.uniforms.beltDays=days;
  shader.vertexShader="uniform float beltDays; attribute float orbitRate;\n"+shader.vertexShader.replace("#include <begin_vertex>",
   "float orbit=orbitRate*beltDays; float beltCos=cos(orbit),beltSin=sin(orbit); vec3 transformed=vec3(beltCos*position.x+beltSin*position.z,position.y,-beltSin*position.x+beltCos*position.z);");
 };
 const layer=new T.Points(g,material);layer.userData.orbitDays=d=>{days.value=d;};
 return layer;
}
