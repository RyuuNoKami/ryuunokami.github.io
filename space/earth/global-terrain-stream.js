
import * as T from "three";

export const MERCATOR_MAX=85.05112878;
const RES=128,WIDTH=RES*3;
const radians=Math.PI/180;
const wrap=(x,n)=>((x%n)+n)%n;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=x=>{const t=clamp(x,0,1);return t*t*(3-2*t);};
export function mercatorGrid(lat,lon,z){
 const n=2**z,p=clamp(lat,-MERCATOR_MAX,MERCATOR_MAX)*radians;
 return [wrap((lon+180)/360,1)*n,(.5-Math.asinh(Math.tan(p))/(2*Math.PI))*n];
}
export function tileNeighborhood(lat,lon,z){
 const n=2**z,[x,y]=mercatorGrid(lat,lon,z);
 return {z,n,x:Math.floor(x)-1,y:clamp(Math.floor(y)-1,0,n-3)};
}
function texel(x,y,data){
 const i=4*(y*WIDTH+x);
 return {height:(data[i]*256+data[i+1]-32768)*.001,covered:data[i+2]/255};
}
function sample(bundle,lat,lon){
 if(!bundle||Math.abs(lat)>=MERCATOR_MAX)return null;
 const [x,y]=mercatorGrid(lat,lon,bundle.z);
 const u=(wrap(x-bundle.x+.5*bundle.n,bundle.n)-.5*bundle.n)/3,v=(y-bundle.y)/3;
 const edge=Math.min(u,v,1-u,1-v);
 if(edge<=0)return null;
 const sx=clamp(u*WIDTH-.5,0,WIDTH-1),sy=clamp(v*WIDTH-.5,0,WIDTH-1);
 const ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy,j=Math.min(WIDTH-1,ix+1),k=Math.min(WIDTH-1,iy+1);
 const abcd=[texel(ix,iy,bundle.data),texel(j,iy,bundle.data),texel(ix,k,bundle.data),texel(j,k,bundle.data)];
 const weights=[(1-fx)*(1-fy),fx*(1-fy),(1-fx)*fy,fx*fy];
 const coverage=abcd.reduce((sum,c,i)=>sum+c.covered*weights[i],0);
 if(coverage<.97)return null;
 return {height:abcd.reduce((sum,c,i)=>sum+c.height*weights[i],0),weight:smooth(edge/.09)};
}

// Bounded terrain enhancement: one local 3×3 atlas, a small LRU of decoded
// neighbourhoods and no network dependency for the underlying whole Earth.
export function makeTerrainStream(uniforms,document,{fetchTile=fetch}={}){
 const canvas=document.createElement("canvas");canvas.width=canvas.height=RES;
 const context=canvas.getContext("2d",{willReadFrequently:true});context.imageSmoothingEnabled=false;
 const cache=new Map();
 let current=null,currentKey="",pending=false,desired="",retryAt=0,lastRequest=-Infinity,mix=0,controller=null;
 const fallback=new Uint8Array([128,0,0,255]);
 const bootstrap=new T.DataTexture(fallback,1,1);
 bootstrap.needsUpdate=true;uniforms.streamedRelief.value=bootstrap;
 function activate(bundle,key) {
  if(!bundle||currentKey===key)return;
  current=bundle;currentKey=key;mix=0;
  if(uniforms.streamedRelief.value!==bootstrap)uniforms.streamedRelief.value.dispose();
  const texture=new T.DataTexture(bundle.data,WIDTH,WIDTH,T.RGBAFormat,T.UnsignedByteType);
  texture.minFilter=texture.magFilter=T.LinearFilter;texture.needsUpdate=true;
  uniforms.streamedRelief.value=texture;
  uniforms.streamGrid.value.set(bundle.x,bundle.y,bundle.n,3);
  uniforms.streamMix.value=0;
 }
 async function assemble(key,grid,signal){
  const data=new Uint8Array(WIDTH*WIDTH*4);
  // Missing tiles have neutral zero elevation and zero contribution.
  for(let i=0;i<data.length;i+=4){data[i]=128;data[i+3]=255;}
  const work=[];
  for(let j=0;j<3;j++)for(let i=0;i<3;i++)work.push([i,j]);
  let filled=0;
  async function load([i,j]){
   try{
    const x=wrap(grid.x+i,grid.n),y=grid.y+j;
    const r=await fetchTile("https://tiles.mapterhorn.com/"+grid.z+"/"+x+"/"+y+".webp",{signal,credentials:"omit",referrerPolicy:"no-referrer"});
    if(!r.ok)return;
    const image=await createImageBitmap(await r.blob(),{colorSpaceConversion:"none"});
    try{
     context.clearRect(0,0,RES,RES);context.drawImage(image,0,0,RES,RES);
     const rgba=context.getImageData(0,0,RES,RES).data;
     for(let v=0;v<RES;v++)for(let u=0;u<RES;u++){
      const src=4*(v*RES+u),height=Math.round(rgba[src]*256+rgba[src+1]+rgba[src+2]/256);
      const dst=4*((j*RES+v)*WIDTH+i*RES+u);
      data[dst]=clamp(height,0,65535)>>8;data[dst+1]=clamp(height,0,65535)&255;data[dst+2]=rgba[src+3];
     }
     filled++;
    }finally{image.close();}
   }catch{/* Offline or missing tile: keep whole-globe ETOPO. */}
  }
  for(let i=0;i<work.length&&!signal.aborted;i+=3)await Promise.all(work.slice(i,i+3).map(load));
  if(!filled||signal.aborted)return null;
  const bundle={...grid,data};cache.set(key,bundle);
  while(cache.size>7)cache.delete(cache.keys().next().value);
  return bundle;
 }
 return {
  update(lat,lon,alt,dt,now,preferOfflineRegion=false){
   const z=alt<3.2?12:alt<15?10:8;
   if(preferOfflineRegion||alt>=70||Math.abs(lat)>MERCATOR_MAX){
    desired="";mix=Math.max(0,mix-dt*3);uniforms.streamMix.value=mix;return;
   }
   const grid=tileNeighborhood(lat,lon,z);
   const key=grid.z+"/"+grid.x+"/"+grid.y;
   desired=key;
   // Do not let fast orbital travel queue a batch for each crossed cell.
   if(cache.has(key)){
    const value=cache.get(key);cache.delete(key);cache.set(key,value);activate(value,key);
   }else if(!pending&&now>=retryAt&&now-lastRequest>=3500){
    pending=true;lastRequest=now;controller=new AbortController();
    const timer=setTimeout(()=>controller?.abort(),8000);
    void assemble(key,grid,controller.signal).then(value=>{
     if(value&&desired===key)activate(value,key);
     if(!value)retryAt=now+12000;
    }).finally(()=>{clearTimeout(timer);pending=false;controller=null;});
   }
   mix=current?Math.min(1,mix+dt*.85):0;uniforms.streamMix.value=mix;
  },
  sample(lat,lon){
   const value=sample(current,lat,lon);
   return value?{height:value.height,weight:value.weight*mix}:null;
  },
  stop(){desired="";controller?.abort();mix=0;uniforms.streamMix.value=0;},
  state:()=>({key:currentKey,mix,pending,cache:cache.size}),
 };
}
