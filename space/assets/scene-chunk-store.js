// Decoded chunk ownership, independent of fetch/GLTF/renderer.
// Budget covers retained cache only; active decode and destination buffers
// are deliberately accounted for separately, not called "bounded memory".
export const abortReason=signal=>signal?.reason??new DOMException("Scene consumer cancelled","AbortError");
export function assertConsumer(signal){if(signal?.aborted)throw abortReason(signal);}

// A caller may stop waiting even when a decoder cannot be interrupted.
// Observe the underlying rejection too; never publish its late result.
export function waitForConsumer(work,signal){
 if(!signal)return Promise.resolve(work);
 return new Promise((resolve,reject)=>{
  const finish=(ok,value)=>{
   signal.removeEventListener("abort",cancel);
   if(signal.aborted)reject(abortReason(signal));else if(ok)resolve(value);else reject(value);
  };
  const cancel=()=>{signal.removeEventListener("abort",cancel);reject(abortReason(signal));};
  Promise.resolve(work).then(value=>finish(true,value),error=>finish(false,error));
  if(signal.aborted)cancel();else signal.addEventListener("abort",cancel,{once:true});
 });
}

// Begin a new ownership generation without mixing its signal with somebody
// else's request. Existing tokens remain permanently stale after begin/cancel.
export function createSceneConsumer(){
 let controller=null,generation=0;
 return {
  begin(){
   controller?.abort();controller=new AbortController();
   const own=controller,id=++generation;
   return Object.freeze({generation:id,signal:own.signal,current:()=>controller===own&&!own.signal.aborted});
  },
  cancel(){controller?.abort();}
 };
}

export function createChunkStore({load,maxBytes=48*1024*1024,maxEntries=64,maxConcurrent=3}){
 if(typeof load!=="function"||!Number.isSafeInteger(maxBytes)||maxBytes<0||
  !Number.isSafeInteger(maxEntries)||maxEntries<0||!Number.isSafeInteger(maxConcurrent)||maxConcurrent<1)throw Error("Invalid chunk store limits");
 const cache=new Map(),pending=new Map(),queue=[];
 let cachedBytes=0,running=0;
 function touch(key,value){cache.delete(key);cache.set(key,value);}
 function remember(key,value){
  if(value.byteLength>maxBytes||!maxEntries||!maxBytes)return;
  // A chunk can only be cached by its current live job.
  if(cache.has(key))cachedBytes-=cache.get(key).byteLength;
  touch(key,value);cachedBytes+=value.byteLength;
  while(cachedBytes>maxBytes||cache.size>maxEntries){
   const oldest=cache.keys().next().value;
   cachedBytes-=cache.get(oldest).byteLength;cache.delete(oldest);
  }
 }
 function remove(entry,subscriber){
  entry.subscribers.delete(subscriber);
  subscriber.signal?.removeEventListener("abort",subscriber.cancel);
 }
 function retire(entry){
  // Abandon only when ALL consumers go away. Do not remove a replacement
  // job the same key may now refer to. An active non-abortable decode keeps
  // its concurrency slot until settled.
  if(pending.get(entry.key)===entry)pending.delete(entry.key);
  if(!entry.active){
   const index=queue.indexOf(entry);if(index>=0)queue.splice(index,1);
  }
  entry.controller.abort();
 }
 function settle(entry,ok,value){
  if(pending.get(entry.key)!==entry||entry.controller.signal.aborted)return;
  pending.delete(entry.key);
  if(ok)remember(entry.key,value);
  for(const subscriber of entry.subscribers){
   remove(entry,subscriber);
   if(ok)subscriber.resolve(value);else subscriber.reject(value);
  }
 }
 async function run(entry){
  entry.active=true;running++;
  try{
   const value=await load(entry.key,entry.controller.signal);
   if(!(value instanceof Uint8Array)||!value.byteLength)throw Error("Invalid decoded chunk");
   // Invariant: load resolves only fully validated bytes; otherwise rejects.
   // A narrow view must not retain an oversized backing buffer in the cache.
   // Returned chunk bytes are borrowed read-only; the reader copies ranges.
   const owned=value.byteOffset===0&&value.byteLength===value.buffer.byteLength?value:new Uint8Array(value);
   settle(entry,true,owned);
  }catch(error){settle(entry,false,error);}
  finally{running--;pump();}
 }
 function pump(){
  while(running<maxConcurrent&&queue.length){
   const entry=queue.shift();
   if(entry.subscribers.size&&pending.get(entry.key)===entry)void run(entry);
  }
 }
 function get(key,{signal}={}){
  if(signal?.aborted)return Promise.reject(abortReason(signal));
  if(cache.has(key)){
   const value=cache.get(key);touch(key,value);
   return waitForConsumer(Promise.resolve(value),signal);
  }
  let entry=pending.get(key);
  if(!entry){
   entry={key,controller:new AbortController(),subscribers:new Set(),active:false};
   pending.set(key,entry);queue.push(entry);
  }
  const promise=new Promise((resolve,reject)=>{
   const subscriber={resolve,reject,signal,cancel:null};
   subscriber.cancel=()=>{
    remove(entry,subscriber);reject(abortReason(signal));
    if(!entry.subscribers.size)retire(entry);
   };
   entry.subscribers.add(subscriber);signal?.addEventListener("abort",subscriber.cancel,{once:true});
  });
  pump();return promise;
 }
 return {get,stats:()=>({cachedBytes,cachedEntries:cache.size,pending:pending.size,queued:queue.length,running})};
}
