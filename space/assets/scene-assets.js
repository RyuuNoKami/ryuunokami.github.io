import { sceneArchive } from "./pack-index.js";
import { assertConsumer,createChunkStore,waitForConsumer } from "./scene-chunk-store.js";
export { createSceneConsumer } from "./scene-chunk-store.js";

const isPackaged=archive=>Boolean(archive?.v===1&&archive.assets?.bridge&&archive.assets?.hull);
export const packagedSpace=isPackaged(sceneArchive);
export const loopbackOrigin=(locationLike=globalThis.location)=>/^(localhost|127\.0\.0\.1|\[::1\])$/.test(locationLike?.hostname??"");

// Reader can be exercised with a synthetic manifest and injected fetch only.
// Runtime uses the existing generated pack-index and exact asset URLs.
export function createSceneAssetReader(archive,{fetcher=(...args)=>fetch(...args),maxBytes,maxEntries,maxConcurrent}={}){
 const packed=isPackaged(archive);
 function chunkInfo(key){
  const item=archive.chunks?.[key];
  if(!item||!/^[a-f0-9]{32}\.bin$/.test(item.file)||
   !Number.isSafeInteger(item.bytes)||item.bytes<=0||item.bytes>8*1024*1024)throw Error("Invalid scene chunk");
  return item;
 }
 async function loadBlock(key,signal){
  const item=chunkInfo(key);
  const response=await fetcher(new URL("./packs/"+item.file,import.meta.url),{signal});
  if(!response.ok)throw Error("Scene chunk unavailable");
  const data=new Uint8Array(await response.arrayBuffer());
  assertConsumer(signal);
  // Keep the slot occupied until decoding really finishes even if cancelled.
  // Never publish/cache invalid or abandoned output.
  const decoded=data[0]===31&&data[1]===139?
   new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()):data;
  assertConsumer(signal);
  if(decoded.byteLength!==item.bytes)throw Error("Scene chunk size mismatch");
  return decoded;
 }
 const store=createChunkStore({load:loadBlock,maxBytes,maxEntries,maxConcurrent});
 async function sceneBytes(id,source,{signal}={}){
  assertConsumer(signal);
  if(!packed){
   const response=await waitForConsumer(fetcher(source,signal?{signal}:undefined),signal);
   if(!response.ok)throw Error("Scene asset unavailable: "+id);
   const data=await waitForConsumer(response.arrayBuffer(),signal);assertConsumer(signal);return data;
  }
  const entry=archive.assets[id];
  if(!entry)throw Error("No packed scene asset: "+id);
  if(!Number.isSafeInteger(entry.bytes)||entry.bytes<=0||!Array.isArray(entry.parts))throw Error("Invalid packed scene entry");
  // Check all declared ranges and total before requesting or allocating.
  // This is the existing pack validation, strengthened for malformed metadata.
  let declared=0;
  for(const part of entry.parts){
   if(!Array.isArray(part)||part.length!==3)throw Error("Invalid packed scene range");
   const [key,offset,count]=part,item=chunkInfo(key);
   if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(count)||offset<0||count<=0||
    offset>item.bytes-count||count>entry.bytes-declared)throw Error("Invalid packed scene range");
   declared+=count;
  }
  if(declared!==entry.bytes)throw Error("Truncated packed scene");
  // Failure of one part cancels this asset's outstanding subscriptions only;
  // shared consumers of valid chunks remain independent.
  const job=new AbortController(),cancel=()=>job.abort(signal.reason);
  signal?.addEventListener("abort",cancel,{once:true});
  try{
   assertConsumer(signal);
   const data=new Uint8Array(entry.bytes);
   let dest=0;
   for(let i=0;i<entry.parts.length;i+=2){
    const window=entry.parts.slice(i,i+2),blocks=await Promise.all(window.map(part=>store.get(part[0],{signal:job.signal})));
    assertConsumer(job.signal);
    for(const [[,offset,count],bytes] of window.map((part,j)=>[part,blocks[j]])){
     if(offset<0||count<=0||offset+count>bytes.length||dest+count>data.length)throw Error("Invalid packed scene range");
     data.set(bytes.subarray(offset,offset+count),dest);dest+=count;
    }
   }
   if(dest!==data.length)throw Error("Truncated packed scene");
   assertConsumer(job.signal);return data.buffer;
  }catch(error){job.abort(error);throw error;}
  finally{signal?.removeEventListener("abort",cancel);}
 }
 async function loadSceneAsset(loader,id,localPath,{signal}={}){
  assertConsumer(signal);
  // Local GLTFLoader.loadAsync has no generation-aware abort API. Discard
  // stale results; do not claim that its internal work was cancelled.
  const bytes=packed?await sceneBytes(id,localPath,{signal}):null;
  assertConsumer(signal);
  const work=packed?loader.parseAsync(bytes,""):loader.loadAsync(localPath.href);
  const asset=await waitForConsumer(work,signal);
  assertConsumer(signal);return asset;
 }
 return {sceneBytes,loadSceneAsset,cacheStats:store.stats};
}
const reader=createSceneAssetReader(sceneArchive);
export const sceneBytes=reader.sceneBytes;
export const loadSceneAsset=reader.loadSceneAsset;
