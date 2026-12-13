import * as T from "three";
import { exhaustState } from "./propulsion-profile.js";

// Mirrored from Navicella.prefab, with the same scale used by the web hull.
const mounts=[
  [-.466,.236,.348],[-.466,-.196,.348],[.466,.236,.348],[.466,-.196,.348],
].map(([x,y,z])=>[x*1.72,y*1.92,z*2.2]);
const capacity=440;
const cold=new T.Color(0x65caff),hot=new T.Color(0xff9f4d),auraColor=new T.Color(0x5dcfff);

export function createPropulsion(scene,{vents=mounts,scale=1}={}) {
  const pos=new Float32Array(capacity*3),rgb=new Float32Array(capacity*3),size=new Float32Array(capacity),alpha=new Float32Array(capacity);
  const geometry=new T.BufferGeometry();
  for(const [name,array,n] of [["position",pos,3],["tint",rgb,3],["diameter",size,1],["opacity",alpha,1]]) {
    geometry.setAttribute(name,new T.BufferAttribute(array,n).setUsage(T.DynamicDrawUsage));
  }
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{screen:{value:700}},
    vertexShader:`
      attribute vec3 tint; attribute float diameter; attribute float opacity;
      uniform float screen; varying vec4 shade;
      void main() {
        vec4 mv=modelViewMatrix*vec4(position,1.0);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(diameter*screen/max(0.35,-mv.z),1.0,46.0);
        shade=vec4(tint,opacity);
      }`,
    fragmentShader:`
      varying vec4 shade;
      void main() {
        float r=length((gl_PointCoord-vec2(0.5))*2.0);
        float glow=pow(max(0.0,1.0-r),1.8);
        float core=pow(max(0.0,1.0-r),5.0);
        if(glow<0.003) discard;
        gl_FragColor=vec4(shade.rgb+vec3(core*0.52),glow*shade.a);
      }`,
  });
  const points=new T.Points(geometry,material);
  points.scale.setScalar(scale);
  points.frustumCulled=false;
  scene.add(points);
  const particles=[], carry=Array(vents.length+1).fill(0);
  let intensity=0;
  function emit(x,y,z,dx,dy,dz,life,radius,glow,color){
    if(particles.length>=capacity) return;
    particles.push({x,y,z,dx,dy,dz,life,age:0,radius,glow,color});
  }
  return { update(ship, pose, dt, pixelHeight, external) {
    points.position.copy(pose.position);
    points.quaternion.copy(pose.quaternion);
    material.uniforms.screen.value=pixelHeight*scale;
    const s=exhaustState(ship,intensity,dt);
    intensity=s.intensity;
    for(let i=0;i<=vents.length;i++){
      const rate=i<vents.length?s.rate:85*s.aura;
      carry[i]+=rate*dt;
      while(carry[i]>=1){
        carry[i]-=1;
        if(i<vents.length){
          const [x,y,z]=vents[i].map(v=>v/scale), spread=(s.boost?.47:.24);
          const power=Math.max(s.throttle,intensity);
          const speed=(s.boost?8:.8+(4.5-.8)*power)*(.35+.65*intensity);
          const a=Math.random()*Math.PI*2,w=Math.random();
          emit(x+.03*Math.cos(a),y+.03*Math.sin(a),z,
            Math.cos(a)*w*spread,Math.sin(a)*w*spread,speed*(.85+.28*Math.random()),
            .31+.11*Math.random(),(s.boost?.17+.1*Math.random():.12+.05*Math.random())*(.45+.55*intensity),intensity*.89,s.boost?hot:cold);
        } else {
          const a=Math.random()*Math.PI*2, r=(external?.78:1.55)+Math.random()*1.25;
          emit(Math.cos(a)*r,Math.sin(a)*r,external?.3:-3.7,
            Math.cos(a)*.12,Math.sin(a)*.12,s.boost?15:7,.24+.11*Math.random(),.06+Math.random()*.045,s.aura*.68,auraColor);
        }
      }
    }
    let count=0;
    for(let i=particles.length-1;i>=0;i--){
      const p=particles[i];
      p.age+=dt;
      if(p.age>=p.life){particles[i]=particles.at(-1);particles.pop();continue;}
      p.x+=p.dx*dt;p.y+=p.dy*dt;p.z+=p.dz*dt;
      const offset=count*3, remaining=1-p.age/p.life;
      pos.set([p.x,p.y,p.z],offset);
      rgb.set([p.color.r,p.color.g,p.color.b],offset);
      size[count]=p.radius*(1.15-.35*remaining);
      alpha[count]=remaining*p.glow;
      count++;
    }
    if(external && !s.muted && intensity>.045){
      const color=s.boost?hot:cold;
      for(const mount of vents){
        const [x,y,z]=mount.map(v=>v/scale);
        if(count>=capacity) break;
        pos.set([x,y,z+.035],count*3);
        rgb.set([color.r,color.g,color.b],count*3);
        size[count]=(s.boost?.29:.18)*(.6+intensity*.4);
        alpha[count]=intensity*.92;
        count++;
      }
    }
    geometry.setDrawRange(0,count);
    for(const attr of Object.values(geometry.attributes)) attr.needsUpdate=true;
  } };
}
