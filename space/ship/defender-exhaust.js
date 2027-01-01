import * as T from "three";
import { defenderExhaustState } from "./propulsion-profile.js?v=cruise-idle1";

// Work in the same local metres as the ship. Sample the back-facing rim
// on each nacelle, then find the two separate exits above/below its midpoint.
export function findDefenderNozzles(hull,frame){
 const inverse=frame.matrixWorld.clone().invert();
 const point=new T.Vector3(),out=[];
 hull.traverse(engine=>{
  if(!/BigShip_Engine(Left|Right)$/i.test(engine.name))return;
  const samples=[],box=new T.Box3();
  engine.traverse(part=>{
   const positions=part.isMesh&&part.geometry.attributes.position;
   if(!positions)return;
   const matrix=inverse.clone().multiply(part.matrixWorld);
   for(let i=0;i<positions.count;i++){
    const p=point.fromBufferAttribute(positions,i).applyMatrix4(matrix).clone();
    box.expandByPoint(p);samples.push(p);
   }
  });
  if(!samples.length)return;
  const aft=box.max.z,band=Math.max(.12,(aft-box.min.z)*.012);
  const mid=(box.min.y+box.max.y)*.5;
  for(const upper of [false,true]){
   const rim=samples.filter(p=>p.z>=aft-band&&(p.y>=mid)===upper);
   if(rim.length<12)continue;
   const edge=new T.Box3().setFromPoints(rim),center=edge.getCenter(new T.Vector3()),width=edge.getSize(new T.Vector3());
   const radius=Math.min(width.x,width.y)*.5;
   if(radius<=.01)continue;
   center.z=aft+Math.max(.06,radius*.035);
   out.push({origin:center.toArray(),radius});
  }
 });
 return out;
}

export function createDefenderExhaust(scene,nozzles){
 const per=72,count=per*nozzles.length;
 const geometry=new T.BufferGeometry();
 for(const [name,array,size] of [
  ["position",new Float32Array(count*3),3],["size",new Float32Array(count),1],
  ["glow",new Float32Array(count),1],["heat",new Float32Array(count),1],
 ])geometry.setAttribute(name,new T.BufferAttribute(array,size).setUsage(T.DynamicDrawUsage));
 const material=new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{height:{value:1}},
  vertexShader:`
   attribute float size,glow,heat;
   uniform float height;
   varying float opacity,hot;
   #include <common>
   #include <logdepthbuf_pars_vertex>
   void main(){
    vec4 p=modelViewMatrix*vec4(position,1.0);
    gl_Position=projectionMatrix*p;
    gl_PointSize=clamp(height*projectionMatrix[1][1]*size/max(1.0,-p.z),1.0,108.0);
    opacity=glow;hot=heat;
    #include <logdepthbuf_vertex>
   }`,
  fragmentShader:`
   varying float opacity,hot;
   #include <common>
   #include <logdepthbuf_pars_fragment>
   void main(){
    #include <logdepthbuf_fragment>
    float r=length(gl_PointCoord-.5)*2.0;
    float aura=pow(max(0.0,1.0-r),1.9);
    float core=pow(max(0.0,1.0-r),5.0);
    float power=opacity*(.85*aura+.37*core);
    if(power<.005)discard;
    vec3 blue=vec3(.04,.31,1.0),ion=vec3(.28,.65,1.0),white=vec3(.74,.87,1.0);
    gl_FragColor=vec4(mix(mix(blue,ion,hot),white,core*(.56+.42*hot)),power);
    #include <colorspace_fragment>
   }`
 });
 const plume=new T.Points(geometry,material);
 plume.frustumCulled=false;scene.add(plume);
 let intensity=0,hot=0,time=0,standby=false;
 const fract=n=>n-Math.floor(n);
 const seeds=Array.from({length:count},(_,i)=>[
  fract(Math.sin((i+1)*469.2)*6173.11),fract(Math.sin((i+1)*136.1)*9128.52),fract(Math.sin((i+1)*743.6)*5581.3),
 ]);
 return {
  update(ship,pose,dt,height,external,reduced=false,thrust=null,transit=false){
   const state=defenderExhaustState(ship,thrust,intensity,dt,transit);
   intensity=state.intensity;standby=Boolean(state.standby);hot=T.MathUtils.lerp(hot,Number(state.boost),1-Math.exp(-dt*9));
   time+=dt;
   plume.visible=external&&intensity>.012;
   if(!plume.visible)return;
   plume.position.copy(pose.position);plume.quaternion.copy(pose.quaternion);
   material.uniforms.height.value=height;
   const attrs=geometry.attributes;
   let used=0;
   for(const [n,{origin:[x,y,z],radius}] of nozzles.entries()){
    attrs.position.setXYZ(used,x,y,z+radius*.12);attrs.size.setX(used,radius*(1.12+.47*hot));
    attrs.glow.setX(used,Math.min(1,intensity*1.12));attrs.heat.setX(used,hot);used++;
    for(let i=1;i<per;i++){
     if(reduced&&i%3)continue;
     const [a,b,c]=seeds[n*per+i];
     if(c>.32+.68*intensity)continue;
     const u=fract(a+time*(.72+hot*.8)*(1+.34*b)),theta=b*Math.PI*2;
     const reach=radius*(6.8+7.2*hot)*(.68+.32*intensity);
     const radial=radius*(.26+2.01*u)*Math.sqrt(c);
     attrs.position.setXYZ(used,x+Math.cos(theta)*radial,y+Math.sin(theta)*radial,z+reach*u);
     attrs.size.setX(used,radius*(.31+.25*hot)*(.91+.42*u));
     attrs.glow.setX(used,intensity*(1-u)**1.16*(.21+.34*c));attrs.heat.setX(used,hot);used++;
    }
   }
   geometry.setDrawRange(0,used);
   for(const attribute of Object.values(attrs))attribute.needsUpdate=true;
  },
  state(){return {visible:plume.visible,count:plume.visible?geometry.drawRange.count:0,intensity,boost:hot,standby};}
 };
}
