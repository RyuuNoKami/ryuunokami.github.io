import * as T from "three";
import {ellipsoid,ease} from "./earth-data.js";

// One batch for walls and roofs. Wall UVs are in metres, not normalized.
export function makeNapoliBuildings(tile,anchor,ground,{lite=false}={}){
 const positions=[],colors=[],uvs=[],parts=[];
 const palette=[0xbb9774,0xc0ad8e,0xb7a189,0xc7b99f,0xb2907c,0xa69282,0xd1bb93];
 const roofs=[0x9b6552,0xa78672,0xaa8268,0x806758,0x988776,0xad8a75];
 const v=new T.Color(), f=new T.Vector3(), a=new T.Vector3(), b=new T.Vector3(), n=new T.Vector3();
 const km=(x,y)=>ellipsoid(x,y);
 const shade=(a,b,t)=>T.MathUtils.lerp(a,b,t);
 const point=(pair,height)=>ellipsoid(pair[0],pair[1],height).map((value,i)=>value-anchor[i]);
 function triangle(p,q,r,tex,color,tone=0){
  positions.push(...p,...q,...r);
  uvs.push(...tex);
  for(let i=0;i<3;i++){colors.push(color.r,color.g,color.b);parts.push(tone);}
 }
 function roofTriangle(p,q,r,color){
  a.fromArray(q).sub(f.fromArray(p));b.fromArray(r).sub(f);
  n.crossVectors(a,b);
  f.set(p[0]+anchor[0],p[1]+anchor[1],p[2]+anchor[2]);
  if(n.dot(f)<0)[q,r]=[r,q];
  triangle(p,q,r,[0,0,0,0,0,0],color);
 }
 let count=0;
 for(const [id,height,raised,source,kind,coords] of tile.buildings){
  const rings=coords.map(r=>Array.from({length:r.length/2},(_,i)=>
   [(r[2*i]+tile.origin[0])/1e6,(r[2*i+1]+tile.origin[1])/1e6]));
  const outer=rings[0], size=outer.length;
  const lat=outer.reduce((s,p)=>s+p[0],0)/size,lon=outer.reduce((s,p)=>s+p[1],0)/size;
  const ring2d=rings.map(r=>r.map(([x,y])=>new T.Vector2((y-lon)*Math.cos(lat*Math.PI/180),x-lat)));
  const area=Math.abs(T.ShapeUtils.area(ring2d[0]))*111000**2;
  if((area<(lite?140:16)&&source==="estimate")||area<4)continue;
  const hash=Array.from(id).reduce((s,c)=>(Math.imul(s,31)+c.charCodeAt(0))>>>0,1);
  const surface=ground(lat,lon)+.002;
  const top=surface+height/1000;
  const heads=[],feet=[];
  for(const ring of rings){
   heads.push(ring.map(p=>point(p,top)));
   feet.push(ring.map(p=>point(p,raised>0?surface+raised/1000:Math.min(top-.001,ground(...p)-.005))));
  }
  const ridge=v.setHex(kind==="roof"?0x888f91:kind==="red"?0x99533c:kind==="stone"?0xb19c79:roofs[hash%roofs.length])
   .multiplyScalar(shade(.89,1.08,(hash%71)/70));
  const tops=heads.flat();
  const triangles=T.ShapeUtils.triangulateShape(ring2d[0],ring2d.slice(1));
  if(!triangles.length)continue;
  for(const [i,j,k] of triangles)roofTriangle(tops[i],tops[j],tops[k],ridge);
  const walls=v.setHex(kind==="stone"?0xaa916f:palette[(hash>>>4)%palette.length]).multiplyScalar(shade(.91,1.06,((hash>>>16)%21)/20));
  for(let h=0;h<rings.length;h++){
   const loop=rings[h],floor=feet[h],roof=heads[h],clockwise=T.ShapeUtils.isClockWise(ring2d[h]);
   for(let j=0;j<loop.length;j++){
    const k=(j+1)%loop.length, p=floor[j],q=floor[k],r=roof[j],s=roof[k];
    const metres=1000*Math.hypot(s[0]-r[0],s[1]-r[1],s[2]-r[2]);
    const v1=-1000*Math.hypot(p[0]-r[0],p[1]-r[1],p[2]-r[2]);
    const v2=-1000*Math.hypot(q[0]-s[0],q[1]-s[1],q[2]-s[2]);
    const tone=kind==="roof"||kind==="stone"||height<7?0:1;
    // In the east,north plane, the cross points away from Earth;
    // reverse wall order on the holes so courtyard walls face the courtyard.
    if(clockwise!==(h===0)){
     triangle(p,q,r,[0,v1,metres,v2,0,0],walls,tone);
     triangle(q,s,r,[metres,v2,metres,0,0,0],walls,tone);
    }else{
     triangle(p,r,q,[0,v1,0,0,metres,v2],walls,tone);
     triangle(q,r,s,[metres,v2,0,0,metres,0],walls,tone);
    }
   }
  }
  count++;
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
 geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
 geometry.setAttribute("facadeUV",new T.Float32BufferAttribute(uvs,2));
 geometry.setAttribute("facade",new T.Float32BufferAttribute(parts,1));
 geometry.computeVertexNormals();
 geometry.computeBoundingSphere();
 const visibility={value:0};
 const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.89});
 material.onBeforeCompile=shader=>{
  shader.uniforms.cityVisibility=visibility;
  shader.vertexShader="attribute vec2 facadeUV; attribute float facade; varying vec2 vFacadeUV; varying float vFacade;\n"+shader.vertexShader
   .replace("#include <begin_vertex>","#include <begin_vertex>\nvFacadeUV=facadeUV; vFacade=facade;");
  shader.fragmentShader="uniform float cityVisibility; varying vec2 vFacadeUV; varying float vFacade;\n"+shader.fragmentShader
   .replace("#include <map_fragment>",String.raw`
    #include <map_fragment>
    // Ordered screen-door fade preserves depth and avoids overlapping translucent roofs.
    vec2 px=mod(gl_FragCoord.xy,4.0);
    float dither=mod(dot(floor(px),vec2(13.0,5.0)),16.0)/16.0;
    if(cityVisibility <= dither) discard;
    vec2 cell=vFacadeUV/vec2(2.6,3.1);
    vec2 pane=abs(fract(cell)-.5);
    float crisp=1.0-smoothstep(.22,.58,max(fwidth(cell.x),fwidth(cell.y)));
    float cut=(1.0-smoothstep(.20,.29,pane.x))*(1.0-smoothstep(.24,.34,pane.y));
    diffuseColor.rgb*=1.0-.44*vFacade*crisp*cut;
   `);
 };
 const mesh=new T.Mesh(geometry,material);
 mesh.visible=false;
 return {mesh,count,update(alt){
  visibility.value=ease((3.7-alt)/2.85);
  mesh.visible=visibility.value>0;
  return {count,visibility:visibility.value,visible:mesh.visible};
 }};
}
