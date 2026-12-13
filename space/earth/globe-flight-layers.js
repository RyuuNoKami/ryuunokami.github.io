
import * as T from "three";
import {localElevation} from "./earth-data.js";
import {mergeEarthElevation,reliefSampler,RELIEF_WIDTH,RELIEF_HEIGHT} from "./globe-flight-model.js";

const assets=new URL("../assets/earth/",import.meta.url);
const photoUrl=new URL("../../experiments/terra-luna/earth.jpg",import.meta.url);
const request=async name=>{
 const response=await fetch(new URL(name,assets));
 if(!response.ok)throw Error(name+" unavailable");
 return response;
};
const packRelief=(data,w,h,wrap=false)=>{
 const values=new DataView(data),bytes=new Uint8Array(w*h*4);
 if(values.byteLength!==w*h*2)throw Error("Invalid elevation grid");
 for(let i=0;i<w*h;i++){
  const estimate=values.getInt16(i*2,true)+32768,j=i*4;
  bytes[j]=estimate>>8;bytes[j+1]=estimate&255;bytes[j+3]=255;
 }
 const texture=new T.DataTexture(bytes,w,h,T.RGBAFormat,T.UnsignedByteType);
 texture.flipY=true;
 if(wrap)texture.wrapS=T.RepeatWrapping;
 texture.magFilter=texture.minFilter=T.LinearFilter;texture.needsUpdate=true;
 return texture;
};
export async function loadGlobeLayers(uniforms){
 const loader=new T.TextureLoader();
 const texture=async(url,{color=false,repeat=false}={})=>{
  const t=await loader.loadAsync(url);
  if(color)t.colorSpace=T.SRGBColorSpace;
  if(repeat)t.wrapS=T.RepeatWrapping;
  t.needsUpdate=true;return t;
 };
 const [globalRaw,photo,clouds,spec,detailRaw,detailPhoto,detailSea]=await Promise.all([
  request("etopo-preview.i16.gz").then(async response=>{
   const bytes=await response.arrayBuffer();
   if(bytes.byteLength===RELIEF_WIDTH*RELIEF_HEIGHT*2)return bytes;
   return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  }),
  texture(photoUrl.href,{color:true,repeat:true}),
  texture(new URL("blue-marble-clouds.jpg",assets).href,{repeat:true}),
  request("napoli.json").then(r=>r.json()),
  request("napoli-dem.i16").then(r=>r.arrayBuffer()),
  texture(new URL("napoli-sentinel.jpg",assets).href,{color:true}),
  texture(new URL("napoli-sea.png",assets).href),
 ]);
 uniforms.relief.value=packRelief(globalRaw,RELIEF_WIDTH,RELIEF_HEIGHT,true);
 uniforms.photo.value=photo;uniforms.cloudMap.value=clouds;
 uniforms.detailPhoto.value=detailPhoto;uniforms.detailSea.value=detailSea;
 uniforms.detailRelief.value=packRelief(detailRaw,spec.width,spec.height);
 uniforms.detailBounds.value.set(spec.west,spec.south,spec.east,spec.north);
 uniforms.detailGrid.value.set(spec.width,spec.height);
 return mergeEarthElevation(reliefSampler(globalRaw),localElevation(spec,detailRaw),spec);
}
