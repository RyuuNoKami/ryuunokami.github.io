import * as T from "three";
import {ellipsoid,ease,regionalLOD,coarseValue} from "./earth-data.js";
const DEG=Math.PI/180;
const tiers=[[16,12],[32,24],[64,48],[128,96],[256,192]];

// Region vertices stay close to the course anchor. At an LOD swap, the new
// grid starts on exactly the old triangles (including their normals).
export function makeNapoliTerrain({spec,elevation,anchor,baseMap,regionalMap,seaMap}){
 const root=new T.Group(), grids=[];
 const uniforms={terrainMorph:{value:1},photoMix:{value:0},regionalMap:{value:regionalMap},seaMap:{value:seaMap},waterPhase:{value:0},waterMix:{value:0}};
 const m=new T.MeshStandardMaterial({map:baseMap,roughness:.88,metalness:0});
 m.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader="attribute vec3 previousPoint; attribute vec3 previousNormal; attribute vec2 regionUV; uniform float terrainMorph; varying vec2 localUV; varying vec3 localPoint;\n"+shader.vertexShader
   .replace("#include <beginnormal_vertex>","vec3 objectNormal=normalize(mix(previousNormal, normal, terrainMorph));")
   .replace("#include <begin_vertex>","vec3 transformed=mix(previousPoint, position, terrainMorph); localUV=regionUV; localPoint=transformed;");
  shader.fragmentShader="uniform sampler2D regionalMap; uniform sampler2D seaMap; uniform float photoMix; uniform float waterPhase; uniform float waterMix; varying vec2 localUV; varying vec3 localPoint;\n float waterHash(vec2 p){return fract(sin(dot(p,vec2(123.4,345.6)))*19142.452);}\n float waterNoise(vec2 p){\n  vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);\n  return mix(mix(waterHash(i),waterHash(i+vec2(1.,0.)),f.x),\n   mix(waterHash(i+vec2(0.,1.)),waterHash(i+vec2(1.,1.)),f.x),f.y);\n }\n"+shader.fragmentShader
   .replace("#include <map_fragment>",`#include <map_fragment>
    float edge=min(min(localUV.x, localUV.y),min(1.0-localUV.x,1.0-localUV.y));
    vec3 aerial=texture2D(regionalMap,localUV).rgb;
    // The local orthophoto is encoded as sRGB (GPU allocates an sRGB texture).
    float fade=smoothstep(0.0,0.16,edge);
    diffuseColor.rgb=mix(diffuseColor.rgb,aerial,fade*photoMix);
    float sea=smoothstep(.22,.80,texture2D(seaMap,localUV).r);
    vec2 seaUV=vec2(dot(localPoint,vec3(.39,.5,.75)),dot(localPoint,vec3(-.72,.21,.53)));
    float coarse=waterNoise(seaUV*2.7+waterPhase*vec2(.02,-.018));
    float flow=waterNoise(seaUV*9.5+vec2(coarse*1.3,waterPhase*.07));
    float micro=waterNoise(seaUV*27.+vec2(waterPhase*.18,flow))*0.72;
    float distant=1.0-smoothstep(.02,.075,length(fwidth(seaUV)));
    float shimmer=pow(max(0.,.24+.38*flow+micro*distant*.42),4.);
    vec2 waveUV=seaUV*vec2(57.,28.);
    float streak=0.5+0.5*sin(waveUV.y+waveUV.x*.55+flow*3.1-waterPhase*.92);
    float bands=pow(streak,5.)*flow*(1.-smoothstep(.20,1.25,length(fwidth(waveUV))));
    float grazing=pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),3.);
    vec3 surface=mix(aerial,vec3(.024,.088,.145),.44)
       +vec3(.048,.072,.10)*shimmer+vec3(.014,.028,.04)*coarse
       +vec3(.069,.145,.20)*(bands*.46+grazing*.14);
    diffuseColor.rgb=mix(diffuseColor.rgb,surface,fade*sea*waterMix);
   `);
 };
 const p1=new T.Vector3(),p2=new T.Vector3(),p3=new T.Vector3(),p4=new T.Vector3();
 const rangeY=spec.north-spec.south,rangeX=spec.east-spec.west;
 function height(lat,lon){
  const u=(lon-spec.west)/rangeX,v=(spec.north-lat)/rangeY;
  const edge=ease(Math.min(u,1-u,v,1-v)/.10);
  // A tiny overlap covers the globe's coarse chords at the edge.
  return .006+Math.max(0,elevation(lat,lon))*edge;
 }
 const point=(lat,lon)=>ellipsoid(lat,lon,height(lat,lon));
 for(const [nx,ny] of tiers){
  const size=(nx+1)*(ny+1), xyz=new Float32Array(size*3), normal=new Float32Array(size*3),
   prev=new Float32Array(size*3),pn=new Float32Array(size*3),uv=new Float32Array(size*2),rv=new Float32Array(size*2),indices=[];
  const old=grids.at(-1),delta=.0011;
  for(let y=0;y<=ny;y++)for(let x=0;x<=nx;x++){
   const u=x/nx,v=y/ny,i=y*(nx+1)+x,lat=spec.north-v*rangeY,lon=spec.west+u*rangeX;
   const pt=point(lat,lon);
   for(let q=0;q<3;q++) xyz[3*i+q]=pt[q]-anchor[q];
   p1.fromArray(point(lat,lon-delta));p2.fromArray(point(lat,lon+delta));
   p3.fromArray(point(lat-delta,lon));p4.fromArray(point(lat+delta,lon));
   p2.sub(p1).cross(p4.sub(p3)).normalize().toArray(normal,3*i);
   for(let k=0;k<3;k++){
    prev[3*i+k]=old?coarseValue(old.xyz,old.nx,old.ny,u,v,k):xyz[3*i+k];
    pn[3*i+k]=old?coarseValue(old.normal,old.nx,old.ny,u,v,k):normal[3*i+k];
   }
   uv[2*i]=(lon+180)/360;uv[2*i+1]=(lat+90)/180;rv[2*i]=u;rv[2*i+1]=1-v;
   if(x<nx&&y<ny){const d=i+nx+1;indices.push(i,d,i+1,i+1,d,d+1);}
  }
  const geo=new T.BufferGeometry();
  for(const [attr,value,n] of [["position",xyz,3],["normal",normal,3],["previousPoint",prev,3],["previousNormal",pn,3],["uv",uv,2],["regionUV",rv,2]])geo.setAttribute(attr,new T.BufferAttribute(value,n));
  geo.setIndex(indices);geo.computeBoundingSphere();geo.boundingSphere.radius+=2;
  const mesh=new T.Mesh(geo,m);root.add(mesh);mesh.visible=false;
  grids.push({nx,ny,xyz,normal,mesh});
 }
 let level=-1;
 function update(alt,dt=0){
  const next=regionalLOD(alt);
  if(next.level!==level){
   if(level>=0)grids[level].mesh.visible=false;
   level=next.level;grids[level].mesh.visible=true;
  }
  uniforms.terrainMorph.value=next.factor;
  uniforms.photoMix.value=ease((720-alt)/620);
  uniforms.waterPhase.value=(uniforms.waterPhase.value+dt*.82)%(Math.PI*200);
  uniforms.waterMix.value=ease((30-alt)/27);
  return {...next,triangles:2*grids[level].nx*grids[level].ny};
 }
 function heightAt(lat,lon){
  const u=T.MathUtils.clamp((lon-spec.west)/rangeX,0,1),v=T.MathUtils.clamp((spec.north-lat)/rangeY,0,1);
  const {nx,ny}=grids.at(-1),i=Math.min(nx-1,Math.floor(u*nx)),j=Math.min(ny-1,Math.floor(v*ny));
  const a=u*nx-i,b=v*ny-j;
  const h=(dx,dy)=>height(spec.north-(j+dy)*rangeY/ny,spec.west+(i+dx)*rangeX/nx);
  return a+b<=1 ? h(0,0)*(1-a-b)+h(1,0)*a+h(0,1)*b :
   h(1,1)*(a+b-1)+h(1,0)*(1-b)+h(0,1)*(1-a);
 }
 return {root,update,heightAt};
}

export function planetMesh(texture){
 const g=new T.SphereGeometry(1,256,128),p=g.getAttribute("position"),uv=g.getAttribute("uv");
 for(let i=0;i<p.count;i++){
  // The SphereGeometry UVs have slight offsets for the duplicated pole vertices.
  const latitude=(uv.getY(i)-.5)*180,lat=latitude*DEG;
  const lon=(Math.abs(latitude)>89.999?0:Math.atan2(-p.getZ(i),p.getX(i))/DEG);
  p.setXYZ(i,...ellipsoid(latitude,lon));
  g.getAttribute("normal").setXYZ(i,Math.cos(lat)*Math.cos(lon*DEG),Math.sin(lat),-Math.cos(lat)*Math.sin(lon*DEG));
 }
 g.computeBoundingSphere();
 return new T.Mesh(g,new T.MeshStandardMaterial({map:texture,roughness:.94}));
}
