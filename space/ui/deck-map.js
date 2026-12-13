import { availableDecks,createDeckLevelCache,deckAt } from "./deck-levels.js";

const names={
 it:{title:"Mappa della nave",radar:"Radar della nave",travel:"Viaggio rapido",seat:"Vicino alla poltrona",window:"Finestrino della plancia",aft:"Corridoio di poppa",crew:"Ponte superiore",hangar:"Hangar · navetta",engineering:"Ponte tecnico",lower:"Ponte inferiore",help:"Scegli una destinazione contrassegnata sulla mappa.",here:"Posizione attuale",close:"Chiudi",cancel:"Annulla",confirm:"Viaggia",level:"Ponte",yourDeck:"Sei su: ",loading:"Planimetria in preparazione…",noGeometry:"Planimetria non disponibile.",noStops:"Nessuna destinazione verificata su questo ponte.",ask:name=>"Vuoi raggiungere: "+name+"?",blocked:"Viaggio non disponibile in questo momento."},
 en:{title:"Deck map",radar:"Deck radar",travel:"Fast travel",seat:"Beside the pilot seat",window:"Bridge window",aft:"Aft corridor",crew:"Upper deck",hangar:"Hangar · shuttle",engineering:"Engineering deck",lower:"Lower deck",help:"Choose a marked destination on the map.",here:"Current position",close:"Close",cancel:"Cancel",confirm:"Travel",level:"Deck",yourDeck:"Current deck: ",loading:"Preparing the deck plan…",noGeometry:"Deck plan unavailable.",noStops:"No verified destination on this deck.",ask:name=>"Travel to "+name+"?",blocked:"Fast travel is unavailable right now."}
};

const TAU=Math.PI*2;
const range=190;
const inRange=(rows,x,z,r)=>rows.filter(([x0,z0,x1,z1])=>x1>=x-r&&x0<=x+r&&z1>=z-r&&z0<=z+r);

function drawDeck(ctx,w,h,view,data,walk,{radar=false,here}={}){
 const {x,z,scale,turned}=view,X=v=>w/2+(v-x)*scale,Z=v=>h/2+(v-z)*scale;
 const project=(a,b)=>turned?[X(b),Z(-a)]:[X(a),Z(b)];
 ctx.clearRect(0,0,w,h);
 ctx.save();
 if(radar){ctx.beginPath();ctx.arc(w/2,h/2,w/2-.5,0,TAU);ctx.clip();}
 ctx.fillStyle="#071825";ctx.fillRect(0,0,w,h);
 ctx.strokeStyle="#17384b";ctx.lineWidth=1;ctx.beginPath();
 const spacing=scale*(scale<4?5:2);
 for(let u=(w/2-x*scale)%spacing;u<w;u+=spacing){ctx.moveTo(u,0);ctx.lineTo(u,h);}
 for(let v=(h/2-z*scale)%spacing;v<h;v+=spacing){ctx.moveTo(0,v);ctx.lineTo(w,v);}
 ctx.stroke();
 if(radar){
  ctx.strokeStyle="#29526a";ctx.beginPath();
  for(const f of [.17,.33,.495]){ctx.moveTo(w/2+w*f,h/2);ctx.arc(w/2,h/2,w*f,0,TAU);}
  ctx.stroke();
 }
 ctx.fillStyle="#264b60";ctx.strokeStyle="#447387";ctx.lineWidth=.55;
 for(const [x0,z0,x1,z1] of data.floors){
  const [a,b]=project(x0,z0),[c,d]=project(x1,z1);
  const box=[Math.min(a,c),Math.min(b,d),Math.abs(c-a),Math.abs(d-b)];
  ctx.fillRect(...box);
  if(!radar&&!data.sampled)ctx.strokeRect(...box);
 }
 if(!radar){
  ctx.strokeStyle="#77aec4";ctx.lineWidth=1.6;ctx.beginPath();
  for(const [x0,z0,x1,z1] of data.walls){
   if(x1-x0>z1-z0){const v=(z0+z1)/2;ctx.moveTo(...project(x0,v));ctx.lineTo(...project(x1,v));}
   else{const u=(x0+x1)/2;ctx.moveTo(...project(u,z0));ctx.lineTo(...project(u,z1));}
  }
  ctx.stroke();
 }
 ctx.fillStyle="#102535";ctx.strokeStyle="#5797a9";ctx.lineWidth=1.1;
 for(const polygon of data.fixtures){
  ctx.beginPath();
  polygon.forEach(([px,pz],i)=>i?ctx.lineTo(...project(px,pz)):ctx.moveTo(...project(px,pz)));
  ctx.closePath();ctx.fill();if(!radar)ctx.stroke();
 }
 if(!radar){
  ctx.fillStyle="#70a7c7";
  for(const [px,pz] of data.doors){const [u,v]=project(px,pz);ctx.fillRect(u-2,v-2,4,4);}
 }
 if(!walk){ctx.restore();return;}
 const [playerX,playerY]=project(walk.x,walk.z);
 ctx.save();ctx.translate(playerX,playerY);ctx.rotate(-walk.yaw-(turned?Math.PI/2:0));
 ctx.fillStyle="#a9edff";ctx.strokeStyle="#071a2a";ctx.lineWidth=2;ctx.beginPath();
 ctx.moveTo(0,-8);ctx.lineTo(5,5);ctx.lineTo(0,3);ctx.lineTo(-5,5);ctx.closePath();ctx.stroke();ctx.fill();ctx.restore();
 if(here){
  ctx.font="650 13px ui-monospace, monospace";ctx.textAlign="center";ctx.lineWidth=3;
  ctx.strokeStyle="#071825";ctx.fillStyle="#a9edff";ctx.strokeText(here,playerX,playerY+21);ctx.fillText(here,playerX,playerY+21);
 }
 ctx.restore();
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
 const picker=element("div",dialog,{className:"deck-map-level-controls"});
 const levelLabel=element("label",picker,{text:c.level});
 const levelPicker=element("select",levelLabel,{id:"deckMapLevel"});
 const currentLabel=element("span",picker,{className:"deck-map-current-level"});
 const layout=element("div",dialog,{className:"deck-map-layout"});
 const map=element("div",layout,{className:"deck-map-plan"}),plan=element("canvas",map,{id:"deckMapPlan"});
 plan.setAttribute("role","img");plan.setAttribute("aria-label",c.title);plan.width=560;plan.height=400;
 const planCtx=plan.getContext("2d");
 const planStatus=element("p",map,{className:"deck-map-status"});
 planStatus.setAttribute("role","status");planStatus.hidden=true;
 const rail=element("section",layout,{className:"deck-map-destinations"});
 element("h3",rail,{text:c.travel});
 const travelHelp=element("p",rail,{text:c.help});
 const list=element("div",rail,{className:"deck-map-stop-list"});
 const confirmation=element("div",rail,{className:"deck-map-confirm"});
 confirmation.hidden=true;
 const titleAsk=element("p",confirmation);
 titleAsk.setAttribute("role","status");
 const choices=element("div",confirmation);
 let visible=false,selected=null,last=-Infinity,previous={},planData=null,selectedFrom=null;
 let catalog=availableDecks([]),currentLevel="command",shownLevel="command",revision=null,inputs={};
 const cache=createDeckLevelCache(doc.defaultView,()=>{planData=null;previous={};});
 const deckName=level=>level?.name[lang]??level?.name.en??c.title;
 function refreshDecks(){
  inputs=defender.deckPlanInputs?.()??{};
  const sections=inputs.sections??[];
  const version=inputs.revision??sections.join(",");
  if(version!==revision){
   revision=version;cache.setRevision(version);catalog=availableDecks(sections);planData=null;previous={};
   levelPicker.replaceChildren();
   for(const level of catalog){const option=element("option",levelPicker,{text:deckName(level)});option.value=level.id;}
  }
  currentLevel=deckAt(catalog,defender.walk.y);
  canvas.dataset.level=currentLevel;
  const label=c.yourDeck+deckName(catalog.find(deck=>deck.id===currentLevel));
  if(currentLabel.textContent!==label)currentLabel.textContent=label;
 }
 levelPicker.addEventListener("change",()=>{
  shownLevel=levelPicker.value;planData=null;select(null);renderPlan();
 });
 const stops=new Map(),controls=new Map();
 const approve=button(choices,c.confirm,()=>{
  if(!selected||!stops.has(selected))return;
  if(travel(selected))close();
  else titleAsk.textContent=c.blocked;
 },"primary");
 approve.id="deckMapConfirm";
 button(choices,c.cancel,()=>{
  const returnTo=selectedFrom;select(null);returnTo?.focus({preventScroll:true});
 });
 function showSelection(){
  confirmation.hidden=selected===null;
  if(selected!==null)titleAsk.textContent=c.ask(c[selected]??selected);
 }
 function select(id,source){
  if(id!==null&&!stops.has(id))return;
  selected=id;selectedFrom=source??null;showSelection();
  for(const [key,{pin,option}] of controls){
   pin.setAttribute("aria-pressed",String(key===selected));
   option.setAttribute("aria-pressed",String(key===selected));
  }
  if(id!==null)approve.focus({preventScroll:true});
 }
 function close(){
  if(dialog.open)dialog.close();
  select(null);
 }
 function toggle(){
  if(dialog.open)close();
  else if(visible){refreshDecks();shownLevel=currentLevel;planData=null;renderPlan();dialog.showModal();}
  return dialog.open;
 }
 dialog.addEventListener("cancel",e=>{e.preventDefault();close();});
 function renderPlan(){
  const walk=defender.walk,w=plan.width,h=plan.height;
  const level=catalog.find(deck=>deck.id===shownLevel)??catalog[0];
  const playerHere=level.id===currentLevel;
  levelPicker.value=level.id;
  plan.dataset.level=level.id;plan.dataset.current=String(playerHere);
  cache.request(level,inputs.floorAt,true);
  const sampled=cache.get(level.id);
  plan.dataset.ready=String(Boolean(sampled));
  planStatus.hidden=Boolean(sampled?.floors.length)||!inputs.floorAt;
  const status=sampled?c.noGeometry:c.loading;
  if(planStatus.textContent!==status)planStatus.textContent=status;
  const live=defender.deckStops().filter(s=>deckAt(catalog,s.y)===level.id);
  const markerKey=live.map(s=>s.id).join(",");
  const help=live.length?c.help:c.noStops;
  if(travelHelp.textContent!==help)travelHelp.textContent=help;
  for(const stop of live){
   stops.set(stop.id,stop);
   if(controls.has(stop.id))continue;
   const name=c[stop.id]??stop.id;
   const pin=button(map,"",e=>select(stop.id,e.currentTarget),"deck-map-pin");
   pin.dataset.deckStop=stop.id;pin.title=name;pin.setAttribute("aria-label",name);pin.setAttribute("aria-pressed","false");
   const option=button(list,name,e=>select(stop.id,e.currentTarget));
   option.dataset.deckStop=stop.id;option.setAttribute("aria-pressed","false");
   controls.set(stop.id,{pin,option});
  }
  const available=new Set(live.map(s=>s.id));
  for(const [id,{pin,option}] of controls)if(!available.has(id)){
   pin.remove();option.remove();controls.delete(id);stops.delete(id);
  }
  if(selected!==null&&!stops.has(selected))select(null);
  if(!planData||planData.level!==level.id||planData.markerKey!==markerKey){
   const y=level.anchor;
   let [x0,z0,x1,z1]=[Infinity,Infinity,-Infinity,-Infinity];
   const floors=sampled?.floors??defender.deckFloor(0,y,0,range);
   for(const [minX,minZ,maxX,maxZ] of floors){
    x0=Math.min(x0,minX);x1=Math.max(x1,maxX);z0=Math.min(z0,minZ);z1=Math.max(z1,maxZ);
   }
   for(const s of live){x0=Math.min(x0,s.x);x1=Math.max(x1,s.x);z0=Math.min(z0,s.z);z1=Math.max(z1,s.z);}
   if(!Number.isFinite(x0))[x0,z0,x1,z1]=level.bounds;
   x0-=1;z0-=1;x1+=1;z1+=1;
   const dx=(x0+x1)/2,dz=(z0+z1)/2,sx=x1-x0,sz=z1-z0;
   const turned=sz>sx*1.35;
   const view={x:turned?dz:dx,z:turned?-dx:dz,turned,
    scale:Math.min((w-52)/(turned?sz:sx),(h-52)/(turned?sx:sz))};
   planData={level:level.id,markerKey,view,floors,sampled:Boolean(sampled),...defender.deckStructure(dx,y,dz,range)};
  }
  const {x,z,scale,turned}=planData.view;
  for(const [id,{pin,option}] of controls){
   const stop=stops.get(id);
   pin.style.left=(50+((turned?stop.z:stop.x)-x)*scale/w*100)+"%";
   pin.style.top=(50+((turned?-stop.x:stop.z)-z)*scale/h*100)+"%";
   pin.disabled=option.disabled=walk.jumpY>.06;
  }
  approve.disabled=walk.jumpY>.06;
  if(planCtx)drawDeck(planCtx,w,h,planData.view,planData,playerHere?walk:null,{here:c.here});
 }
 function update(show,now){
  visible=show;
  if(!show){host.hidden=true;if(dialog.open)close();return;}
  if(host.hidden){host.hidden=false;last=-Infinity;}
  if(now-last<90)return;
  last=now;
  refreshDecks();
  const walk=defender.walk,x=Math.round(walk.x/2)*2,z=Math.round(walk.z/2)*2;
  const current=catalog.find(level=>level.id===currentLevel);
  cache.request(current,inputs.floorAt);
  const sampled=cache.get(currentLevel);
  const w=canvas.width,h=canvas.height,scale=10;
  if(previous.x!==x||previous.z!==z||previous.level!==currentLevel||Math.abs((previous.y??Infinity)-walk.y)>.25||now-previous.at>1000){
   const floors=sampled?inRange(sampled.floors,x,z,13):defender.deckFloor(x,walk.y,z,13);
   previous={x,y:walk.y,z,at:now,level:currentLevel,floors,...defender.deckStructure(x,walk.y,z,13)};
  }
  if(radarCtx)drawDeck(radarCtx,w,h,{x:walk.x,z:walk.z,scale},previous,walk,{radar:true});
  if(dialog.open)renderPlan();
 }
 return {update,close,toggle,get isOpen(){return dialog.open;}};
}
