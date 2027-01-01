// R4.1A mockable host adapter, not imported by the game. Dialogs, readiness,
// safety and effects are injected; no global DOM, storage, clock or URL reads.
// A future host must bind these capabilities to existing game callbacks once.
import {initialArchiveVisit,advanceArchiveVisit,archiveVisitBlocked,
 archiveVisitCanFocus,archiveVisitCanSetScanFocus} from "./archive-visit-owner.js";
const help=k=>k==="startup-help"||k==="manual-help";
const scan=k=>k==="scan-guided"||k==="scan-free";
const slot=k=>help(k)?"help":k==="mode"?"mode":"dossier";
const timeoutMs=2000; // injected scheduler, fail-stop only, never advances
export function createArchiveVisitHost(api){
 let state=initialArchiveVisit(),processing=false,evaluating=false,checkingAlive=false,queue=[],faultReported=false;
 const busy=()=>processing||evaluating||checkingAlive;
 const bindings=new Map();
 const nodes=[api.dialogs.help,api.dialogs.mode,api.dialogs.dossier];
 const allClosed=()=>nodes.every(n=>n.open===false);
 function retire(b){
  if(!b||b.retired)return;b.retired=true;
  if(bindings.get(b.node)===b)bindings.delete(b.node);
  b.node.removeEventListener("close",b.listener);b.cancelWatch?.();b.cancelWatch=null;
 }
 function stop(){
  if(!state.terminal)state=advanceArchiveVisit(state,{type:"terminal"}).state;
  queue=[];for(const b of [...bindings.values()]){try{retire(b)}catch{/* terminal stays terminal */}}
 }
 function alive(){
  if(state.terminal)return false;
  if(checkingAlive)return true;
  checkingAlive=true;
  try{if(api.alive()!==true){stop();return false;}return !state.terminal;}
  catch{fault("lifecycleCheckFailed");return false;}
  finally{checkingAlive=false;}
 }
 function fault(reason){
  stop();if(!faultReported){faultReported=true;try{api.onFault?.(reason)}catch{/* no retry */}}
 }
 const ownerMatches=(token,status)=>state.owner?.token===token&&state.owner.status===status;
 const pendingMatches=(token,stage)=>state.pending?.token===token&&state.pending.stage===stage;
 function actualClose(b,event){
  if(b.retired||b.observed||bindings.get(b.node)!==b||event?.isTrusted!==true||event.target!==b.node||event.currentTarget!==b.node||b.node.open!==false)return;
  try{
   if(!alive())return;
   if(!ownerMatches(b.token,"open")){fault("unexpectedNativeClose");return;}
   b.observed=true;
   // Retire and clean up under the dispatcher guard, including injected
   // remove/cancel callbacks; no gap for a reentrant user action.
   if(alive())dispatch({type:"closed",token:b.token,cleanupKind:b.kind,binding:b},true);
  }catch{fault("closeCleanupFailed");}
 }
 function bind(node,token,kind){
  if(bindings.has(node))throw Error("dialog already bound");
  const b={node,token,kind,retired:false,observed:false,cancelWatch:null,listener:null};
  b.listener=event=>actualClose(b,event);bindings.set(node,b);node.addEventListener("close",b.listener);
  if(!alive()||bindings.get(node)!==b){
   // An injected add may stop before registration completes: remove again
   // even if stop already retired the original binding.
   try{node.removeEventListener("close",b.listener);}catch{/* terminal already wins */}
   return null;
  }
  return b;
 }
 function execute(cmd){
  if(!alive())return;
  switch(cmd.type){
  case "show":{
   if(!ownerMatches(cmd.token,"opening"))return;
   const node=api.dialogs[slot(cmd.kind)];
   const live=allClosed()&&!bindings.has(node)&&api.dialogLive(node)===true;
   if(!alive()||!ownerMatches(cmd.token,"opening"))return;
   if(!live||!allClosed()||bindings.has(node)){fault("unsafeShow");return;}
   let b;
   try{
    b=bind(node,cmd.token,cmd.kind);
    if(!b||!alive()||!ownerMatches(cmd.token,"opening"))return;
    if(api.prepare(cmd.kind,cmd.page,cmd.token)!==true)throw Error("prepare refused");
    if(!alive())return;
    node.showModal();
    if(!alive())return;
    const liveAfter=node.open===true&&api.dialogLive(node)===true;
    if(!alive()||!ownerMatches(cmd.token,"opening"))return;
    if(!liveAfter||node.open!==true||bindings.get(node)!==b)throw Error("show refused");
    dispatch({type:"showResult",token:cmd.token,shown:true},true);
   }catch{
    if(!alive())return;
    if(node.open===false){retire(b);if(alive()&&ownerMatches(cmd.token,"opening"))dispatch({type:"showResult",token:cmd.token,shown:false},true);}
    else fault("showUncertain");
   }return;
  }
  case "close":{
   if(!ownerMatches(cmd.token,"open")||!pendingMatches(cmd.handoffToken,"closing")||state.pending.sourceToken!==cmd.token)return;
   const node=api.dialogs[slot(state.owner.kind)],b=bindings.get(node);
   if(!b||b.token!==cmd.token||node.open!==true){fault("closeUncertain");return;}
   try{node.close();}catch{
    if(alive()){
     if(b.retired||b.observed)fault("closeThrewAfterEvent");
     else dispatch({type:"closeFailed",token:cmd.token,handoffToken:cmd.handoffToken,stillOpen:node.open===true},true);
    }
    return;
   }
   if(!alive()||b.retired||b.observed)return; // synchronous native event already observed
   if(node.open!==false){dispatch({type:"closeFailed",token:cmd.token,handoffToken:cmd.handoffToken,stillOpen:node.open===true},true);return;}
   // Exact pending source; a missing native event is never a successful close.
   const cancelWatch=api.scheduleWatchdog(()=>{
    if(!b.retired&&!b.observed&&bindings.get(node)===b&&pendingMatches(cmd.handoffToken,"closing")&&state.pending.sourceToken===cmd.token)fault("closeEventTimeout");
   },timeoutMs);
   if(typeof cancelWatch!=="function")fault("watchdogUnavailable");
   else if(b.retired||state.terminal)cancelWatch();else b.cancelWatch=cancelWatch;
   return;
  }
  case "retainOpen":{
   if(!ownerMatches(cmd.token,"open"))return;
   const node=api.dialogs[slot(cmd.kind)],old=bindings.get(node);
   const live=old&&old.token===cmd.previousToken&&node.open===true&&api.dialogLive(node)===true;
   if(!alive()||!ownerMatches(cmd.token,"open"))return;
   if(!live||node.open!==true||bindings.get(node)!==old){fault("retainUncertain");return;}
   retire(old);
   if(!alive()||!ownerMatches(cmd.token,"open"))return;
   if(node.open!==true){fault("retainUncertain");return;}
   bind(node,cmd.token,cmd.kind);return;
  }
  case "recheck":{
   if(!pendingMatches(cmd.token,"recheck"))return;
   const p=state.pending;
   const permitted=allClosed()&&(p.restoring?api.canRestore(cmd.kind):cmd.kind==="archive"?api.canArchive(p.origin?.kind):api.canAdmit(cmd.kind))===true;
   if(alive())dispatch({type:"admit",token:cmd.token,eligible:permitted},true);return;
  }
  case "modeChosen":case "scanClosed":{
   const isMode=cmd.type==="modeChosen",stage=isMode?"mode-commit":"scan-commit";
   if(!pendingMatches(cmd.token,stage))return;
   let applied=false;
   try{applied=(isMode?api.chooseMode(cmd.mode):api.scanClosed(cmd.kind))===true;}catch{/* no retry */}
   if(alive())dispatch({type:isMode?"modeResult":"scanResult",token:cmd.token,applied},true);return;
  }
  case "focus":{
   if(archiveVisitCanFocus(state,cmd)&&api.focusLive(cmd,state.owner?.kind??null)===true&&alive()&&archiveVisitCanFocus(state,cmd))api.focus(cmd);
   return;
  }
  case "scanCommitted":{
   if(archiveVisitCanSetScanFocus(state,cmd)&&api.scanFocusLive(cmd)===true&&alive()&&archiveVisitCanSetScanFocus(state,cmd))api.scanFocus(cmd);
   return;
  }
  case "preferenceChoice":return; // data in returned command, no storage effect
  case "blocked":fault(cmd.reason);return;
  default:fault("unknownCommand");
  }
 }
 function dispatch(action,internal=false){
  if(!alive())return null;
  if(processing){if(internal)queue.push(action);return null;}
  processing=true;let first=null;
  try{
   queue.push(action);
   while(queue.length&&alive()){
    const action=queue.shift();
    if(action.expectedState&&action.expectedState!==state)continue;
    if(action.type==="closed"&&action.cleanupKind){
     if(!ownerMatches(action.token,"open")||!action.binding?.observed||bindings.get(action.binding.node)!==action.binding)continue;
     retire(action.binding);if(!alive()||!ownerMatches(action.token,"open"))break;
     if(api.cleanup?.(action.cleanupKind,action.token)===false){fault("closeCleanupFailed");break;}
     if(!alive())break;
    }
    const r=advanceArchiveVisit(state,action);state=r.state;if(first===null)first=r;
    for(const cmd of r.commands){if(!alive())break;execute(cmd);}
   }
  }catch{fault("hostCommandFailed");}finally{processing=false;queue=[];}
  return first;
 }
 function request(type,fields={},expectedState=null){
  if(busy()||!alive()||expectedState&&expectedState!==state)return null;
  return dispatch({type,...fields,expectedState});
 }
 function evaluate(gate,reason){
  if(busy()||!alive())return null;
  const pinned=state;evaluating=true;
  try{
   const eligible=gate()===true;
   // Native close may legitimately arrive during the gate. Its state change
   // invalidates this prior admission; user reentry is denied throughout.
   return alive()&&state===pinned?{eligible,pinned}:null;
  }catch{fault(reason);return null;}
  finally{evaluating=false;}
 }
 function gated(type,fields,gate){
  const checked=evaluate(gate,"eligibilityFailed");return checked?request(type,{...fields,eligible:checked.eligible},checked.pinned):null;
 }
 return Object.freeze({
  blocked:()=>archiveVisitBlocked(state),state:()=>state,stop,
  begin({hasTest,hasIntro,preferSkip}={}){
   if(typeof hasTest!=="boolean"||typeof hasIntro!=="boolean"||typeof preferSkip!=="boolean")return null;
   const checked=evaluate(()=>api.ready(),"readinessFailed");
   if(!checked?.eligible)return null;
   return hasTest&&!hasIntro?request("adoptDirectFixture",{hasTest,hasIntro},checked.pinned):request("start",{preferSkip},checked.pinned);
  },
  manualHelp(){return gated("manualHelp",{},()=>api.canHelp());},
  scanOpen(kind){return gated("scanOpen",{kind},()=>api.canScan(kind));},
  helpPage(token,page){return request("helpPage",{token,page});},
  skipVisit(token){return request("skipVisit",{token});},
  chooseMode(token,mode){return request("chooseMode",{token,mode});},
  archive(token,returnFocus){return gated("archiveRequest",{token,returnFocus},()=>api.canArchive(state.owner?.kind));},
  preference(token,value,explicit){return request("preference",{token,value,explicit});},
  // Eventual host must call immediately before explicit storage, never persist
  // a delayed command after its exact live Help owner or terminal changed.
  canApplyPreference(cmd){
   if(cmd?.type!=="preferenceChoice"||typeof cmd.value!=="boolean")return false;
   const checked=evaluate(()=>{
    const o=state.owner,node=api.dialogs.help,b=bindings.get(node);
    return !state.pending&&help(o?.kind)&&ownerMatches(cmd.token,"open")&&b?.token===cmd.token&&node.open===true&&api.dialogLive(node)===true;
   },"preferenceEligibilityFailed");
   return checked?.eligible===true;
  },
 });
}
