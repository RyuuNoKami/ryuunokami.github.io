import { availableDecks,deckAt } from "./deck-levels.js";

const names={
 it:{title:"Viaggio rapido",radar:"Radar della nave",seat:"Vicino alla poltrona",window:"Finestrino della plancia",aft:"Corridoio di poppa",crew:"Ponte superiore",hangar:"Hangar · navetta",engineering:"Ponte tecnico",lower:"Ponte inferiore",help:"Scegli un punto di interesse.",close:"Chiudi",cancel:"Annulla",confirm:"Viaggia",yourDeck:"Sei su: ",noStops:"Nessuna destinazione disponibile.",ask:name=>"Vuoi raggiungere: "+name+"?",blocked:"Viaggio non disponibile in questo momento."},
 en:{title:"Fast travel",radar:"Deck radar",seat:"Beside the pilot seat",window:"Bridge window",aft:"Aft corridor",crew:"Upper deck",hangar:"Hangar · shuttle",engineering:"Engineering deck",lower:"Lower deck",help:"Choose a point of interest.",close:"Close",cancel:"Cancel",confirm:"Travel",yourDeck:"Current deck: ",noStops:"No destination available.",ask:name=>"Travel to "+name+"?",blocked:"Fast travel is unavailable right now."}
};

const TAU=Math.PI*2;
const radarRange=13;
export function groupDeckStops(catalog,stops){
 return catalog.map(level=>({level,stops:stops.filter(stop=>deckAt(catalog,stop.y)===level.id)}))
  .filter(group=>group.stops.length);
}

// Local schematic only, limited to the small circular radar around the player.
// No full-deck sampling, plan canvas, or geometric marker placement.
function drawRadar(ctx,w,h,walk,data){
 const x=walk.x,z=walk.z,scale=10;
 const X=v=>w/2+(v-x)*scale,Z=v=>h/2+(v-z)*scale;
 ctx.clearRect(0,0,w,h);
 ctx.save();ctx.beginPath();ctx.arc(w/2,h/2,w/2-.5,0,TAU);ctx.clip();
 ctx.fillStyle="#071825";ctx.fillRect(0,0,w,h);
 ctx.strokeStyle="#17384b";ctx.lineWidth=1;ctx.beginPath();
 const spacing=scale*2;
 for(let u=(w/2-x*scale)%spacing;u<w;u+=spacing){ctx.moveTo(u,0);ctx.lineTo(u,h);}
 for(let v=(h/2-z*scale)%spacing;v<h;v+=spacing){ctx.moveTo(0,v);ctx.lineTo(w,v);}
 ctx.stroke();
 ctx.strokeStyle="#29526a";ctx.beginPath();
 for(const f of [.17,.33,.495]){ctx.moveTo(w/2+w*f,h/2);ctx.arc(w/2,h/2,w*f,0,TAU);}
 ctx.stroke();
 ctx.fillStyle="#264b60";
 for(const [x0,z0,x1,z1] of data.floors)ctx.fillRect(X(x0),Z(z0),X(x1)-X(x0),Z(z1)-Z(z0));
 ctx.fillStyle="#102535";
 for(const polygon of data.fixtures){
  ctx.beginPath();polygon.forEach(([px,pz],i)=>i?ctx.lineTo(X(px),Z(pz)):ctx.moveTo(X(px),Z(pz)));
  ctx.closePath();ctx.fill();
 }
 ctx.save();ctx.translate(w/2,h/2);ctx.rotate(-walk.yaw);
 ctx.fillStyle="#a9edff";ctx.strokeStyle="#071a2a";ctx.lineWidth=2;ctx.beginPath();
 ctx.moveTo(0,-8);ctx.lineTo(5,5);ctx.lineTo(0,3);ctx.lineTo(-5,5);ctx.closePath();ctx.stroke();ctx.fill();
 ctx.restore();ctx.restore();
}

export function createDeckMap(doc,defender,lang,travel){
 const c=names[lang]??names.en,host=doc.getElementById("deckMap"),canvas=doc.getElementById("deckMapCanvas");
 doc.getElementById("deckMapTitle").textContent=c.radar;
 canvas.width=canvas.height=192;
 canvas.setAttribute("aria-label",c.radar);
 const radarCtx=canvas.getContext("2d");
 function element(tag,parent,{text="",className="",id=""}={}){
  const node=doc.createElement(tag);node.textContent=text;node.className=className;
  if(id)node.id=id;
  parent.append(node);return node;
 }
 function button(parent,text,fn,className=""){
  const b=element("button",parent,{text,className});b.type="button";b.addEventListener("click",fn);return b;
 }
 const dialog=element("dialog",doc.body,{id:"deckMapDialog",className:"deck-map-dialog"});
 const head=element("header",dialog),title=element("h2",head,{id:"deckMapDialogTitle",text:c.title});
 dialog.setAttribute("aria-labelledby",title.id);
 const exit=button(head,c.close,close);exit.autofocus=true;
 const currentLabel=element("p",dialog,{className:"deck-map-current-level"});
 currentLabel.setAttribute("role","status");
 const travelHelp=element("p",dialog,{className:"deck-map-help",text:c.help});
 const list=element("div",dialog,{className:"deck-map-stop-list"});
 const confirmation=element("div",dialog,{className:"deck-map-confirm"});
 confirmation.hidden=true;
 const titleAsk=element("p",confirmation);titleAsk.setAttribute("role","status");
 const choices=element("div",confirmation);
 let selected=null,last=-Infinity,previous={},selectedFrom=null;
 let catalog=availableDecks([]),currentLevel="command",revision=null,menuStale=true,menuDirty=true;
 const deckName=level=>level?.name[lang]??level?.name.en??c.title;
 function refreshDecks(){
  // Only metadata is read. floorAt remains owned by navigation/travel, never
  // used to sample a plan here.
  const inputs=defender.deckPlanInputs?.()??{},sections=inputs.sections??[];
  const version=inputs.revision??sections.join(",");
  if(version!==revision){
   revision=version;catalog=availableDecks(sections);previous={};menuStale=true;
  }
  currentLevel=deckAt(catalog,defender.walk.y);
  canvas.dataset.level=currentLevel;
  const label=c.yourDeck+deckName(catalog.find(level=>level.id===currentLevel));
  if(currentLabel.textContent!==label)currentLabel.textContent=label;
 }
 const stops=new Map(),controls=new Map();
 const approve=button(choices,c.confirm,()=>{
  if(!selected||!stops.has(selected))return;
  // Travel still invokes the existing authoritative safe-standing validator
  // and callback; stale destinations never bypass this check.
  if(travel(selected))close();
  else titleAsk.textContent=c.blocked;
 },"primary");
 approve.id="deckMapConfirm";
 button(choices,c.cancel,()=>{
  const returnTo=selectedFrom;select(null);returnTo?.focus();
 });
 function select(id,source){
  if(id!==null&&!stops.has(id))return;
  selected=id;selectedFrom=source??null;confirmation.hidden=selected===null;
  if(selected!==null)titleAsk.textContent=c.ask(c[selected]??selected);
  for(const [key,option] of controls)option.setAttribute("aria-pressed",String(key===selected));
  if(id!==null)approve.focus();
 }
 function close(){
  if(dialog.open)dialog.close();
  select(null);
 }
 // Opening capability belongs to the guarded gameplay event, not to the next radar frame.
 function toggle(canOpen){
  if(dialog.open)close();
  else if(canOpen===true){refreshDecks();menuDirty=true;renderMenu();dialog.showModal();}
  return dialog.open;
 }
 dialog.addEventListener("cancel",e=>{e.preventDefault();close();});
 dialog.addEventListener("keydown",e=>{if(e.key==="Escape"&&dialog.open){e.preventDefault();e.stopPropagation();close();}});
 function renderMenu(){
  if(menuDirty||menuStale){
   // One bounded list of verified stops per opening (and collision revision).
   // No repeated floor-plan geometry work while the menu is idle.
   const groups=groupDeckStops(catalog,defender.deckStops());
   const previousSelection=selected;
   list.replaceChildren();stops.clear();controls.clear();
   for(const {level,stops:destinations} of groups){
    const group=element("section",list,{className:"deck-map-group"});
    group.dataset.deckLevel=level.id;
    const heading=element("h3",group,{text:deckName(level),id:"deckMapGroup-"+level.id});
    group.setAttribute("aria-labelledby",heading.id);
    const entries=element("div",group,{className:"deck-map-stop-items"});
    for(const stop of destinations){
     stops.set(stop.id,stop);
     const option=button(entries,c[stop.id]??stop.id,e=>select(stop.id,e.currentTarget));
     option.dataset.deckStop=stop.id;option.setAttribute("aria-pressed","false");
     controls.set(stop.id,option);
    }
   }
   travelHelp.textContent=groups.length?c.help:c.noStops;
   menuDirty=false;menuStale=false;
   select(previousSelection!==null&&stops.has(previousSelection)?previousSelection:null,controls.get(previousSelection));
  }
  const disabled=defender.walk.jumpY>.06;
  for(const option of controls.values())if(option.disabled!==disabled)option.disabled=disabled;
  if(approve.disabled!==disabled)approve.disabled=disabled;
 }
 function update(show,now){
  if(!show){host.hidden=true;if(dialog.open)close();return;}
  if(host.hidden){host.hidden=false;last=-Infinity;}
  if(now-last<90)return;
  last=now;refreshDecks();
  const walk=defender.walk,x=Math.round(walk.x/2)*2,z=Math.round(walk.z/2)*2;
  if(previous.x!==x||previous.z!==z||previous.level!==currentLevel||Math.abs((previous.y??Infinity)-walk.y)>.25||now-previous.at>1000){
   previous={x,y:walk.y,z,at:now,level:currentLevel,floors:defender.deckFloor(x,walk.y,z,radarRange),...defender.deckStructure(x,walk.y,z,radarRange)};
  }
  if(radarCtx)drawRadar(radarCtx,canvas.width,canvas.height,walk,previous);
  if(dialog.open)renderMenu();
 }
 return {update,close,toggle,get isOpen(){return dialog.open;}};
}
