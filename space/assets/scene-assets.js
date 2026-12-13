import { sceneArchive } from "./pack-index.js";

export const packagedSpace=Boolean(sceneArchive?.v===1&&sceneArchive.assets?.bridge&&sceneArchive.assets?.hull);
export const loopbackOrigin=(locationLike=globalThis.location)=>/^(localhost|127\.0\.0\.1|\[::1\])$/.test(locationLike?.hostname??"");

// Content-addressed chunks are shared by concurrent loads, then released from
// decoded memory. The browser HTTP cache can retain their compressed bytes.
const pending=new Map(),lru=new Map();
const keep=6;
let running=0;
const queue=[];
function throttle(job){
 return new Promise((resolve,reject)=>{
  const run=()=>{
   running++;
   job().then(resolve,reject).finally(()=>{running--;queue.shift()?.();});
  };
  if(running<3)run();else queue.push(run);
 });
}
async function loadBlock(key){
 const item=sceneArchive.chunks[key];
 if(!item||!/^[a-f0-9]{32}\.bin$/.test(item.file))throw Error("Invalid scene chunk");
 const response=await fetch(new URL("./packs/"+item.file,import.meta.url));
 if(!response.ok)throw Error("Scene chunk unavailable");
 const data=new Uint8Array(await response.arrayBuffer());
 const decoded=data[0]===31&&data[1]===139?
  new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()):data;
 if(decoded.byteLength!==item.bytes)throw Error("Scene chunk size mismatch");
 return decoded;
}
function block(key){
 if(lru.has(key)){const cached=lru.get(key);lru.delete(key);lru.set(key,cached);return Promise.resolve(cached);}
 if(pending.has(key))return pending.get(key);
 const promise=throttle(()=>loadBlock(key)).then(bytes=>{
  lru.set(key,bytes);if(lru.size>keep)lru.delete(lru.keys().next().value);
  return bytes;
 }).finally(()=>pending.delete(key));
 pending.set(key,promise);return promise;
}
export async function sceneBytes(id,source){
 if(!packagedSpace){
  const response=await fetch(source);
  if(!response.ok)throw Error("Scene asset unavailable: "+id);
  return response.arrayBuffer();
 }
 const entry=sceneArchive.assets[id];
 if(!entry)throw Error("No packed scene asset: "+id);
 const data=new Uint8Array(entry.bytes);
 let dest=0;
 for(let i=0;i<entry.parts.length;i+=2){
  const window=entry.parts.slice(i,i+2),blocks=await Promise.all(window.map(part=>block(part[0])));
  for(const [[,offset,count],bytes] of window.map((part,j)=>[part,blocks[j]])){
   if(offset<0||count<=0||offset+count>bytes.length||dest+count>data.length)throw Error("Invalid packed scene range");
   data.set(bytes.subarray(offset,offset+count),dest);dest+=count;
  }
 }
 if(dest!==data.length)throw Error("Truncated packed scene");
 return data.buffer;
}
export function loadSceneAsset(loader,id,localPath){
 return packagedSpace?sceneBytes(id,localPath).then(bytes=>loader.parseAsync(bytes,"")):loader.loadAsync(localPath.href);
}
