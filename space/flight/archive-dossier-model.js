// R4.1B0: read-only local archive presentation model. No mission/route state,
// DOM, dialog lifecycle, network, storage or runtime consumer. The existing
// dossier API is the only content authority; nested content is returned by
// reference and must be treated read-only by the eventual view.
import {signals,dossier} from "./mission.js";
const frozen=x=>Object.freeze(x);
const index=(x,n)=>Number.isSafeInteger(x)&&x>=0&&x<n;
const initialFor=sectionId=>frozen({sectionId,projectIndex:null,lastProject:null,proof:false,pageIndex:0});
// Same logical page boundaries as existing dossier-view: overview, cards
// with second detail page only when body+proof/action exist, actions, contact/QR.
function pagesFor(data){
 return 1+data.cards.reduce((n,card)=>n+1+Number(Boolean(card.body&&(card.proof||card.action))),0)+
  Number(Boolean(data.actions?.length))+(data.contacts?2:0);
}
export function createArchiveDossierModel(lang){
 if(lang!=="it"&&lang!=="en")return null;
 const contents=new Map(signals.map(signal=>[signal.id,dossier(signal,lang)]));
 const sections=frozen(signals.map(({id})=>frozen({id,title:contents.get(id).title})));
 const status=lang==="it"?"Archivio di bordo · Consultazione":"Onboard archive · Reference";
 const initial=initialFor("missions");
 function valid(state){
  if(!state||!contents.has(state.sectionId)||typeof state.proof!=="boolean")return false;
  const data=contents.get(state.sectionId);
  if(state.sectionId==="missions"){
   if(state.pageIndex!==0||!(state.lastProject===null||index(state.lastProject,data.cards.length)))return false;
   if(state.projectIndex===null)return !state.proof;
   return index(state.projectIndex,data.cards.length)&&state.lastProject===state.projectIndex&&(!state.proof||Boolean(data.cards[state.projectIndex].proof));
  }
  return state.projectIndex===null&&state.lastProject===null&&!state.proof&&index(state.pageIndex,pagesFor(data));
 }
 function read(state){
  if(!valid(state))return null;
  const data=contents.get(state.sectionId),projects=state.sectionId==="missions";
  // No planet/beacon status, ordinal, unlock/mission count or progress is
  // exposed. Section selection and reading pages are local presentation only.
  return frozen({status,section:sections.find(s=>s.id===state.sectionId),content:data,
   kind:projects?(state.projectIndex===null?"projects":"project-detail"):"dossier-pages",
   project:projects&&state.projectIndex!==null?data.cards[state.projectIndex]:null,
   returnProjectIndex:state.lastProject,proof:state.proof,pageIndex:state.pageIndex,
   pageCount:projects?null:pagesFor(data)});
 }
 const rejected=(state,reason)=>frozen({accepted:false,state,reason});
 const accepted=state=>frozen({accepted:true,state,reason:null});
 function transition(state,action){
  if(!valid(state))return rejected(state,"invalidState");
  if(!action||typeof action.type!=="string")return rejected(state,"invalidAction");
  const data=contents.get(state.sectionId),projects=state.sectionId==="missions";
  switch(action.type){
  case "section":
   if(!contents.has(action.id))return rejected(state,"unknownSection");
   return accepted(action.id===state.sectionId?state:initialFor(action.id));
  case "project":
   if(!projects||state.projectIndex!==null||!index(action.index,data.cards.length))return rejected(state,"invalidProject");
   return accepted(frozen({...state,projectIndex:action.index,lastProject:action.index,proof:false}));
  case "projectBack":
   if(!projects||state.projectIndex===null)return rejected(state,"notProjectDetail");
   return accepted(frozen({...state,projectIndex:null,proof:false}));
  case "proof":
   if(!projects||state.projectIndex===null||!data.cards[state.projectIndex].proof)return rejected(state,"noProof");
   return accepted(frozen({...state,proof:!state.proof}));
  case "page":
   if(projects||!index(action.index,pagesFor(data)))return rejected(state,"invalidPage");
   return accepted(action.index===state.pageIndex?state:frozen({...state,pageIndex:action.index}));
  default:return rejected(state,"unknownAction");
  }
 }
 return frozen({sections,initial,read,transition});
}
