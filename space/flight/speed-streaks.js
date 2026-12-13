import * as T from "three";
import { advanceFlightFeedback } from "./flight-feedback.js";

// Short, tapered white streaks around the hull, separate from engine exhaust.
// Render in the ship pass (metres), so the hull and cockpit occlude them.
export function createSpeedStreaks(scene,hullSpan){
 const capacity=160,geometry=new T.BufferGeometry();
 const position=new T.BufferAttribute(new Float32Array(capacity*6),3).setUsage(T.DynamicDrawUsage);
 const alpha=new T.BufferAttribute(new Float32Array(capacity*2),1).setUsage(T.DynamicDrawUsage);
 geometry.setAttribute("position",position);
 geometry.setAttribute("aFade",alpha);
 const material=new T.ShaderMaterial({
  transparent:true,blending:T.AdditiveBlending,depthWrite:false,
  vertexShader:`
   attribute float aFade;
   varying float opacity;
   #include <common>
   #include <logdepthbuf_pars_vertex>
   void main(){
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
    opacity=aFade;
    #include <logdepthbuf_vertex>
   }`,
  fragmentShader:`
   varying float opacity;
   #include <common>
   #include <logdepthbuf_pars_fragment>
   void main(){
    #include <logdepthbuf_fragment>
    gl_FragColor=vec4(1.0,1.0,1.0,opacity);
    #include <colorspace_fragment>
   }`
 });
 const lines=new T.LineSegments(geometry,material);
 lines.frustumCulled=false;lines.visible=false;scene.add(lines);
 const fract=n=>n-Math.floor(n);
 const seeds=Array.from({length:capacity},(_,i)=>{
  const seed=k=>fract(Math.sin((i+1)*k)*9721.718);
  const a=seed(32.67)*Math.PI*2,r=.39+1.12*seed(54.97);
  return [Math.cos(a)*r,Math.sin(a)*r,seed(76.11),seed(14.21)];
 });
 const travel=new T.Vector3(),forward=new T.Vector3(0,0,-1);
 let phase=0,feedback={streak:0,pullback:0};
 return {
  update({ship,center,spin,speed,enabled,boost,dt,reduced}){
   feedback=advanceFlightFeedback(feedback,{speed,boost,dt,reduced});
   const power=feedback.streak;
   lines.visible=enabled&&power>.004;
   if(!lines.visible)return;
   travel.set(ship.velocity[0],ship.velocity[1],-ship.velocity[2]);
   if(travel.lengthSq()>1e-14)
    lines.quaternion.setFromUnitVectors(forward,travel.normalize()).premultiply(spin);
   lines.position.copy(center);
   phase+=dt*(.10+1.2*power);
   const count=Math.floor(92+power*(capacity-92));
   for(let i=0;i<count;i++){
    const [x,y,start,size]=seeds[i],u=fract(start+phase*(.78+.49*size));
    const k=2*i,z=(-1.5+3.45*u)*hullSpan,length=hullSpan*(.014+.103*power)*(.5+size*.7);
    const edge=T.MathUtils.smoothstep(u,0,.12)*(1-T.MathUtils.smoothstep(u,.76,1));
    position.setXYZ(k,x*hullSpan,y*hullSpan,z);
    position.setXYZ(k+1,x*hullSpan,y*hullSpan,z+length);
    alpha.setX(k,edge*power*(.35+.44*size));
    alpha.setX(k+1,0);
   }
   geometry.setDrawRange(0,count*2);
   position.needsUpdate=alpha.needsUpdate=true;
  },
  state:()=>({intensity:feedback.streak,count:lines.visible?geometry.drawRange.count/2:0,
   direction:forward.clone().applyQuaternion(lines.quaternion).toArray()}),
  get pullback(){return feedback.pullback;}
 };
}
