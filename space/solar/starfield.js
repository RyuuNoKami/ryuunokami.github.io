import * as T from "three";

export function makeStars() {
  let seed=25;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const pts=[];
  for(let i=0;i<1600;i++){
    const y=rand()*2-1,a=rand()*Math.PI*2,r=1600+rand()*380,h=Math.sqrt(1-y*y)*r;
    pts.push(Math.cos(a)*h,y*r,Math.sin(a)*h);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(pts,3));
  return new T.Points(geo,new T.PointsMaterial({color:0xbad8ff,size:4.8,transparent:true,opacity:.7}));
}
