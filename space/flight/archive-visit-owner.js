// R4.0: pure modal/visit ownership. No DOM, storage, mission or physics calls.
// A host must execute commands once, then return the exact token on observed
// close/show/admission. Gameplay remains blocked through all handoffs/faults.
const help=k=>k==="startup-help"||k==="manual-help";
const scan=k=>k==="scan-guided"||k==="scan-free";
const source=k=>help(k)||k==="mode";
const natural=x=>Number.isSafeInteger(x)&&x>=0;
const focusKey=x=>typeof x==="string"&&x.length>0&&x.length<=64;
const validToken=x=>natural(x)&&x>0;
const frozen=x=>Object.freeze(x);
const item=(kind,page=0,focus=null)=>frozen({kind,page,focus});
const result=(accepted,state,commands=[],reason=null)=>frozen({accepted,state,commands:frozen(commands.map(frozen)),reason});
const reject=(state,reason)=>result(false,state,[],reason);
export function initialArchiveVisit(){return frozen({serial:0,started:false,terminal:false,fault:null,owner:null,pending:null});}
export function archiveVisitBlocked(state){return state.terminal||!state.started||Boolean(state.fault||state.owner||state.pending);}
const next=state=>validToken(state.serial+1)?state.serial+1:null;
function fault(state,reason){return result(true,frozen({...state,owner:null,pending:null,fault:reason}),[{type:"blocked",reason}]);}
function open(state,target,{origin=null,restoring=false}={}){
 const token=next(state);if(token===null)return fault(state,"tokenExhausted");
 const owner=frozen({...target,token,status:"opening",origin,restoring});
 return result(true,frozen({...state,serial:token,owner,pending:null}),[{type:"show",token,kind:owner.kind,page:owner.page}]);
}
function pending(state,target,{stage="recheck",origin=null,restoring=false,mode=null}={}){
 const token=next(state);if(token===null)return fault(state,"tokenExhausted");
 const p=frozen({token,stage,sourceToken:stage==="closing"?state.owner.token:null,target,origin,restoring,mode});
 return result(true,frozen({...state,serial:token,pending:p,owner:stage==="closing"?state.owner:null}),
  [stage==="closing"?{type:"close",token:p.sourceToken,handoffToken:token}:{type:"recheck",token,kind:target.kind,restoring}]);
}
const restore=(state,origin)=>origin?pending(state,origin,{restoring:true}):fault(state,"missingOrigin");
const matching=(owner,action,status)=>owner&&owner.status===status&&validToken(action.token)&&owner.token===action.token;
// A host consumes each returned command once, synchronously, and rechecks any
// deferred focus against current ownership before touching the DOM.
export function archiveVisitCanFocus(state,command){
 if(state.terminal||state.fault||state.pending||command?.type!=="focus"||!validToken(command.token))return false;
 return state.owner?state.owner.status==="open"&&state.owner.token===command.token:state.started&&state.serial===command.token;
}
// After scanResult success the host may resolve the existing tour-end or
// flight focus target only while this exact commit remains current. The host
// also checks the actual modal/DOM target is visible, live and appropriate
// before focusing; these pure permissions never assert DOM availability.
export function archiveVisitCanSetScanFocus(state,command){
 return !state.terminal&&!state.fault&&!state.pending&&!state.owner&&state.started&&
  command?.type==="scanCommitted"&&scan(command.kind)&&validToken(command.token)&&state.serial===command.token;
}

// Commands are data, not effects. `eligible` is a host recheck, not authorization
// inferred from the current modal. `preferSkip` is an externally read preference.
export function advanceArchiveVisit(state,action){
 if(!action||typeof action.type!=="string")return reject(state,"invalidAction");
 if(state.terminal)return reject(state,"terminal");
 const o=state.owner,p=state.pending;
 switch(action.type){
 case "terminal":return result(true,frozen({...state,terminal:true,owner:null,pending:null}),[]);
 case "start":
  if(state.serial!==0||state.started||o||p||state.fault||typeof action.preferSkip!=="boolean")return reject(state,"alreadyStarted");
  return open(state,item(action.preferSkip?"mode":"startup-help",0,"heading"));
 case "adoptDirectFixture":
  // Compatibility only: the host supplies the exact existing direct-entry
  // predicate, not a new URL/query or implicit mode choice. No storage/focus.
  if(state.serial!==0||state.started||o||p||state.fault||action.hasTest!==true||action.hasIntro!==false)return reject(state,"notDirectFixture");
  return result(true,frozen({...state,serial:1,started:true}));
 case "manualHelp":
  if(archiveVisitBlocked(state)||action.eligible!==true)return reject(state,"notSafeFlight");
  return open(state,item("manual-help",0,"heading"));
 case "scanOpen":
  if(archiveVisitBlocked(state)||action.eligible!==true||!scan(action.kind))return reject(state,"notSafeScan");
  return open(state,item(action.kind,0,"heading"));
 case "showResult":
  if(!matching(o,action,"opening")||p||typeof action.shown!=="boolean")return reject(state,"staleShow");
  if(!action.shown){
   const cleared=frozen({...state,owner:null});
   // Archive refusal restores exact origin via a fresh admission token; refused
   // restoration/startup/scan UI remains blocked, never implies a scan success.
   return o.kind==="archive"&&!o.restoring?restore(cleared,o.origin):fault(cleared,"showRejected");
  }
  return result(true,frozen({...state,owner:frozen({...o,status:"open"})}),[{type:"focus",token:o.token,key:o.focus}]);
 case "helpPage":
  if(!matching(o,action,"open")||p||!help(o.kind)||!natural(action.page))return reject(state,"notHelp");
  return result(true,frozen({...state,owner:frozen({...o,page:action.page})}));
 case "preference":
  if(!matching(o,action,"open")||p||!help(o.kind)||typeof action.value!=="boolean"||action.explicit!==true)return reject(state,"notExplicitPreference");
  return result(true,state,[{type:"preferenceChoice",token:o.token,value:action.value}]);
 case "skipVisit":
  if(!matching(o,action,"open")||p||o.kind!=="startup-help")return reject(state,"notStartupHelp");
  // Visit-only: no preference command. Same normal mode-choice ordering.
  return pending(state,item("mode",0,"heading"),{stage:"closing"});
 case "chooseMode":
  if(!matching(o,action,"open")||p||o.kind!=="mode"||!["guided","free"].includes(action.mode))return reject(state,"notMode");
  return pending(state,item("flight",0,"flight"),{stage:"closing",mode:action.mode});
 case "archiveRequest":
  if(!matching(o,action,"open")||p||!source(o.kind)||action.eligible!==true||!focusKey(action.returnFocus))return reject(state,"notSafeArchive");
  return pending(state,item("archive",0,"heading"),{stage:"closing",origin:item(o.kind,o.page,action.returnFocus)});
 case "closeFailed":
  if(!matching(o,action,"open")||!p||p.stage!=="closing"||p.sourceToken!==o.token||action.handoffToken!==p.token)return reject(state,"staleCloseFailure");
  // Only the host-confirmed still-open source can be retained. Renew its
  // owner token so a delayed close from the abandoned request is stale.
  if(action.stillOpen!==true)return fault(state,"closeUncertain");
  {const token=next(state);if(token===null)return fault(state,"tokenExhausted");
   const owner=frozen({...o,token,focus:p.origin?.focus??o.focus});
   return result(true,frozen({...state,serial:token,pending:null,owner}),[
    {type:"retainOpen",previousToken:o.token,token,kind:o.kind,page:o.page},{type:"focus",token,key:owner.focus}]);}
 case "closed":
  if(!matching(o,action,"open"))return reject(state,"staleClose");
  if(p){
   if(p.stage!=="closing"||p.sourceToken!==o.token)return reject(state,"notPendingSource");
   const handoff=frozen({...p,stage:"recheck"});
   return result(true,frozen({...state,owner:null,pending:handoff}),[{type:"recheck",token:p.token,kind:p.target.kind,restoring:p.restoring}]);
  }
  {const cleared=frozen({...state,owner:null});
   if(o.kind==="archive")return restore(cleared,o.origin);
   if(o.kind==="startup-help")return pending(cleared,item("mode",0,"heading"));
   if(o.kind==="manual-help"){
    // End the heading focus intent with the modal owner. A delayed show
    // focus cannot masquerade as the new return-to-trigger focus.
    const token=next(state);if(token===null)return fault(cleared,"tokenExhausted");
    return result(true,frozen({...cleared,serial:token}),[{type:"focus",token,key:"help-trigger"}]);
   }
   if(scan(o.kind)){
    const token=next(state);if(token===null)return fault(state,"tokenExhausted");
    // Host performs its existing scan close once, synchronously. A failure
    // is terminal for this visit flow; never retry a potentially advanced route.
    const commit=frozen({token,stage:"scan-commit",kind:o.kind});
    return result(true,frozen({...cleared,serial:token,pending:commit}),[{type:"scanClosed",token,kind:o.kind}]);
   }
   // Mode cannot be dismissed into gameplay without a validated choice.
   return fault(cleared,"unexpectedClose");}
 case "admit":
  if(!p||p.stage!=="recheck"||o||action.token!==p.token||typeof action.eligible!=="boolean")return reject(state,"staleAdmission");
  if(!action.eligible){
   const cleared=frozen({...state,pending:null});
   return p.target.kind==="archive"?restore(cleared,p.origin):fault(cleared,"admissionRejected");
  }
  if(p.target.kind==="flight"){
   if(!["guided","free"].includes(p.mode))return fault(state,"missingMode");
   const commit=frozen({...p,stage:"mode-commit"});
   return result(true,frozen({...state,pending:commit}),[{type:"modeChosen",token:p.token,mode:p.mode}]);
  }
  return open(state,p.target,{origin:p.origin,restoring:p.restoring});
 case "modeResult":
  if(o||!p||p.stage!=="mode-commit"||action.token!==p.token||typeof action.applied!=="boolean")return reject(state,"staleModeResult");
  if(!action.applied)return fault(state,"modeRejected");
  return result(true,frozen({...state,pending:null,started:true}),[{type:"focus",token:p.token,key:"flight"}]);
 case "scanResult":
  if(o||!p||p.stage!=="scan-commit"||action.token!==p.token||typeof action.applied!=="boolean")return reject(state,"staleScanResult");
  if(!action.applied)return fault(state,"scanCloseRejected");
  // The host may now focus the next dossier/tour-end/flight as appropriate;
  // no second scanClosed command or automatic advancement is emitted.
  return result(true,frozen({...state,pending:null}),[{type:"scanCommitted",token:p.token,kind:p.kind}]);
 default:return reject(state,"unknownAction");
 }
}
