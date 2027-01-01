// Mode selection is per visit; only the automatic command guide is optional.
export const guidePreference="portfolio-space:skip-controls-v1";

const content={
 it:{
  mode:"Come vuoi esplorare?", intro:"Scegli chi tiene i comandi.",
  guided:"Tour guidato",guidedText:"La nave segue una rotta già impostata. Puoi prendere il comando quando vuoi.",
  free:"Esplorazione libera",freeText:"Parti senza rotta automatica e decidi tu dove andare.",
  back:"Torna al portfolio", help:"Comandi di bordo", close:"Torna al volo", next:"Scegli come esplorare",
  skip:"Non mostrare automaticamente questa guida", reopen:"Puoi riaprirla in qualsiasi momento dal pulsante «?».",
  flight:"Ai comandi", foot:"A piedi sulla Defender", mouse:"Mouse", touch:"Su telefono o tablet",
  drive:"Allinea e avanza / arretra", strafeReal:"Spostamento laterale",strafe:"Virata laterale",
  up:"Sali / scendi",boost:"Boost della nave", brake:"Frena",scan:"Scansiona",
  camera:"Cambia camera",seat:"Alzati / siediti",portal:"Varco durante il tour",cursor:"Libera il cursore; in volo clicca per riprenderlo",land:"Vai alla navetta quando compare l’avviso",
  returnShuttle:"Salta alla Defender dalla navetta",
  aim:"Clic per catturare, Alt o Esc per liberare",zoom:"Zoom esterno",move:"Muovi il mouse",wheel:"Rotellina",
  walk:"Cammina",run:"Corri tenendo premuto",jump:"Salta",pilot:"Prima persona / vista pilota", returnSeat:"Siediti vicino alla poltrona",projector:"Interagisci guardando la base da vicino",map:"Apri l’atlante",travel:"Apri viaggio rapido",
  touchText:"Levetta sinistra per muoverti, destra per la visuale. I pulsanti a schermo seguono la modalità.",
  touchFoot:"A piedi usa Corri e Salta al posto di Boost e Scansiona."
 },
 en:{
  mode:"How do you want to explore?",intro:"Choose who takes the controls.",
  guided:"Guided tour",guidedText:"The ship follows a planned route. Take over whenever you like.",
  free:"Free exploration",freeText:"Start without autopilot and pick your own destinations.",
  back:"Back to portfolio",help:"Flight controls",close:"Return to flight",next:"Choose how to explore",
  skip:"Don't show this guide automatically",reopen:"You can always open it again with «?».",
  flight:"At the controls",foot:"On foot aboard the Defender",mouse:"Mouse",touch:"On phones and tablets",
  drive:"Align and move forward / reverse",strafeReal:"Move sideways",strafe:"Turn sideways",
  up:"Ascend / descend",boost:"Ship boost",brake:"Brake",scan:"Scan",
  camera:"Change camera",seat:"Stand / sit",portal:"Portal during the tour",cursor:"Release the cursor; click to recapture in flight",land:"Go to the shuttle when landing is offered",
  returnShuttle:"Jump back to the Defender from the shuttle",
  aim:"Click to capture, Alt or Esc to release",zoom:"Exterior zoom",move:"Move mouse",wheel:"Scroll wheel",
  walk:"Walk",run:"Hold to run",jump:"Jump",pilot:"First person / pilot view",returnSeat:"Sit when near the seat",projector:"Interact while near and facing the projector",map:"Open the atlas",travel:"Open fast travel",
  touchText:"Move with the left stick and look with the right one. On-screen buttons change with your mode.",
  touchFoot:"On foot, Run and Jump replace Boost and Scan."
 },
};
export function createFlightOnboarding(doc,{lang,real,selectMode,clear,focusFlight}){
 const c=content[lang==="it"?"it":"en"],get=id=>doc.getElementById(id);
 const dialog=get("flightMode"),help=get("flightHelp"),question=get("openFlightHelp"),skip=get("skipFlightHelp");
 function text(id,message){get(id).textContent=c[message];}
 for(const [id,key] of Object.entries({
  flightModeTitle:"mode",flightModeIntro:"intro",modeGuided:"guided",modeGuidedText:"guidedText",
  modeFree:"free",modeFreeText:"freeText",modeBack:"back",flightHelpTitle:"help",
  closeFlightHelp:"close",skipFlightHelpLabel:"skip",flightHelpTip:"reopen"
 }))text(id,key);
 get("modeBack").href="../?lang="+lang;
 question.setAttribute("aria-label",c.help);question.title=c.help;
 const add=(parent,tag,value,className)=>{
  const element=doc.createElement(tag);if(value)element.textContent=value;
  if(className)element.className=className;parent.append(element);return element;
 };
 const contentHost=get("flightHelpControls");
 const grid=add(contentHost,"div",null,"flight-help-grid");
 function rows(title,list,mouse=false){
  const group=add(grid,"section",null,"flight-help-group");add(group,"h3",title);
  const dl=add(group,"dl");
  for(const [keys,action] of list){
   const dt=add(dl,"dt"),dd=add(dl,"dd",action);
   if(mouse)add(dt,"span",null,"flight-mouse "+keys[0]).setAttribute("aria-hidden","true");
   for(const key of mouse?keys.slice(1):keys)add(dt,"kbd",key);
  }
 }
 rows(c.flight,[
  [["W","S"],c.drive],[["A","D"],real?c.strafeReal:c.strafe],[["Space","Ctrl"],c.up],
  [["Shift"],c.boost],[["X"],c.brake],[["F"],c.scan],[["V"],c.camera],[["M"],c.map],[["Alt"],c.cursor],
  ...(real?[[["C"],c.seat],[["J"],c.portal],[["L"],c.land],[["R"],c.returnShuttle]]:[])
 ]);
 rows(c.mouse,[
  [["mouse-motion",c.move],c.aim],
  ...(real?[[["mouse-wheel",c.wheel],c.zoom]]:[])
 ],true);
 if(real)rows(c.foot,[[["W","A","S","D"],c.walk],[["Shift"],c.run],[["Space"],c.jump],[["V"],c.pilot],[["F"],c.projector],[["M"],c.travel],[["C"],c.returnSeat]]);
 const touch=add(contentHost,"section",null,"flight-help-touch");
 touch.setAttribute("aria-label",c.touch);add(touch,"p",c.touchText);if(real)add(touch,"p",c.touchFoot);

 // The touch guide describes only controls actually present in that input mode.
 const touchRows=lang==="it"?[
  ["Levetta sinistra","Manovra: spinta, retro e movimento laterale"],["Levetta destra","Visuale e virata"],
  ["Boost / Freno","Accelera o frena"],["Scansiona","Tieni premuto quando il segnale è a portata"],
  ["Vista / AUTO","Cambia visuale o prendi il comando"],["Atlante / Allinea","Apri la mappa o riallinea la rotta quando disponibile"],
  ...(real?[["Navetta / Rientro","Azioni contestuali quando disponibili"],["Corri / Salta","Comandi a piedi"],["Viaggio rapido","Scegli una destinazione a bordo"]]:[])
 ]:[
  ["Left stick","Thrust, reverse and sideways movement"],["Right stick","Look and turn"],
  ["Boost / Brake","Accelerate or slow down"],["Scan","Hold when the signal is in range"],
  ["View / AUTO","Change view or take control"],["Atlas / Align","Open the map or align to course when available"],
  ...(real?[["Shuttle / Return","Contextual actions when available"],["Run / Jump","On-foot controls"],["Fast travel","Choose a destination aboard"]]:[])
 ];
 const mobile=()=>doc.documentElement.hasAttribute("data-touch-flight");
 const nav=get("helpReadingNav"),prev=get("helpPrev"),next=get("helpNext"),counter=get("helpPage");
 const italian=lang==="it";
 nav.setAttribute("aria-label",italian?"Pagine dei comandi":"Control guide pages");
 prev.setAttribute("aria-label",italian?"Pagina precedente":"Previous page");
 next.setAttribute("aria-label",italian?"Pagina successiva":"Next page");
 const groups=[{title:italian?"Volo":"Flight",rows:touchRows.slice(0,6)},
  ...(real?[{title:italian?"Esplorazione a piedi":"On-foot exploration",rows:touchRows.slice(6)}]:[])];
 const introduction=touch.querySelector("p"),foot=touch.querySelectorAll("p")[1];
 const pages=groups.map((group,index)=>{
  const page=add(touch,"section",null,"flight-touch-page");
  add(page,"h3",group.title);
  if(index===0&&introduction)page.append(introduction);
  const list=add(page,"dl",null,"flight-touch-list");
  for(const [key,action] of group.rows){const tile=add(list,"div",null,"flight-touch-item");add(tile,"dt",key);add(tile,"dd",action);}
  if(index===groups.length-1&&foot)page.append(foot);
  return page;
 });
 const layer=add(help,"div",null,"flight-guide-layer");layer.setAttribute("aria-hidden","true");
 const svgNS="http://www.w3.org/2000/svg";
 function guideSvg(tag,attrs){const node=doc.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));return node;}
 const uiRect=id=>{const el=get(id);if(!el||el.hidden||!el.getClientRects().length||getComputedStyle(el).visibility==="hidden")return null;const r=el.getBoundingClientRect();return r.width&&r.height?r:null;};
 let pageIndex=0;
 function drawGuide(){
  const win=doc.defaultView;
  const W=win.innerWidth,H=win.innerHeight,portrait=W<=H,footPage=pageIndex===1;
  const visual=mobile()&&(portrait?W>=350&&H>=650:W>=620&&H>=310)&&(win.visualViewport?.scale??1)<=1.25;
  help.toggleAttribute("data-guide-visual",visual);help.toggleAttribute("data-guide-foot",visual&&footPage);layer.replaceChildren();
  get("flightHelpTitle").textContent=visual?(footPage?(italian?"Briefing di bordo":"Deck briefing"):(italian?"Briefing di volo":"Flight briefing")):c.help;
  get("flightHelpTip").textContent=visual?(footPage?(italian?"02 / Esplorazione interna":"02 / Deck exploration"):(italian?"01 / Sistemi di volo":"01 / Flight systems")):c.reopen;
  if(!visual||!help.open)return;
  const walking=doc.documentElement.hasAttribute("data-walking");
  // The foot preview has no flight radar rows.  Anchor its portrait heading
  // below the measured compact toolbar, including any wrap or safe-area inset.
  if(footPage&&portrait){
    const toolbar=doc.querySelector(".cockpit .top")?.getBoundingClientRect();
    help.style.setProperty("--guide-foot-header-top",Math.max(58,Math.ceil((toolbar?.bottom??0)+8))+"px");
  }else help.style.removeProperty("--guide-foot-header-top");
  const controls=footPage?[
    ["driveStick",italian?"Muoviti sul ponte":"Move around the deck"],["aimStick",italian?"Guardati intorno":"Look around"],
    ["boost",italian?"Tieni premuto":"Hold to sprint"],["scan",italian?"Supera ostacoli":"Clear obstacles"],
    ["openAtlas",italian?"Viaggio rapido":"Fast travel"],["view",italian?"Prima persona / pilota":"First person / pilot"]
  ]:[
    ["driveStick",italian?"Avanza, arretra, trasla":"Forward, reverse, strafe"],["aimStick",italian?"Orienta la nave":"Steer the ship"],
    ["brake",italian?"Riduci velocità":"Reduce speed"],["boost",italian?"Spinta extra":"Extra thrust"],["scan",italian?"Tieni premuto a portata":"Hold when in range"],
    ["openAtlas",italian?"Sistema solare in 3D":"3D solar system"],["mobileTour",get("mobileTour").getAttribute("aria-pressed")==="true"?(italian?"Prendi il comando":"Take control"):(italian?"Riprendi il tour":"Resume the tour")],["view",italian?"Ponte / esterno":"Deck / exterior"],["align",italian?"Punta la destinazione":"Face the destination"]
  ];
  // Contextual controls absent from the current HUD are shown as explicitly non-interactive demonstrations.
  const examples=new Map();
  function example(id,label,x,y,w=46,h=44){
    const n=add(layer,"span",label,"guide-demo-control");n.dataset.guideDemo=id;n.style.cssText="left:"+x+"px;top:"+y+"px;width:"+w+"px;height:"+h+"px";examples.set(id,n.getBoundingClientRect());
  }
  const left=uiRect("driveStick"),right=uiRect("aimStick"),actions=doc.querySelector(".flight-actions")?.getBoundingClientRect();
  if(footPage&&!walking&&actions&&right){
    example("boost",italian?"Corri":"Run",actions.right-94,actions.top,44,44);
    example("scan",italian?"Salta":"Jump",actions.right-46,actions.top,44,44);
  }else if(!footPage&&!uiRect("scan")&&actions&&right){
    example("scan","Scan",Math.max(8,actions.left-50),actions.top,46,44);
  }
  if(footPage&&!walking){const atlas=uiRect("openAtlas"),view=uiRect("view");if(atlas)example("openAtlas",italian?"Vai":"Go",atlas.left,atlas.top,atlas.width,atlas.height);else if(view)example("openAtlas",italian?"Vai":"Go",Math.max(4,view.left-48),view.top,44,44);}
  const target=id=>examples.get(id)||uiRect(id);
  if(W>H){
    const a=controls.filter(([id])=>["brake","boost","scan"].includes(id)).map(([id])=>target(id)).filter(Boolean);
    const lo=(left?.right??0)+8,hi=Math.min(right?.left??W,...a.map(r=>r.left))-8;
    if(hi-lo>=260){help.style.setProperty("--guide-footer-width",Math.min(430,hi-lo)+"px");help.style.setProperty("--guide-footer-center",(lo+hi)/2+"px");}
    else{help.style.removeProperty("--guide-footer-width");help.style.removeProperty("--guide-footer-center");}
  }else{help.style.removeProperty("--guide-footer-width");help.style.removeProperty("--guide-footer-center");}
  const svg=guideSvg("svg",{viewBox:`0 0 ${W} ${H}`,class:"flight-guide-targets"});layer.append(svg);
  const sections=[
    add(layer,"section",null,"guide-sector guide-sector-left"),
    add(layer,"section",null,"guide-sector guide-sector-right")
  ];
  add(sections[0],"h3",footPage?(italian?"Movimento":"Movement"):(italian?"Pilotaggio":"Piloting"));
  add(sections[1],"h3",footPage?(italian?"Sistemi di bordo":"Deck systems"):(italian?"Navigazione":"Navigation"));
  const leftIds=new Set(["driveStick","aimStick","brake","boost",...(footPage?["scan"]:[])]);
  let number=0;
  for(const [id,title] of controls){
    const r=target(id);if(!r)continue;number++;
    svg.append(guideSvg("rect",{x:r.left-1,y:r.top-1,width:r.width+2,height:r.height+2,rx:8,class:"guide-highlight","data-guide-target":id}));
    const marker=add(layer,"span",String(number),"guide-number");marker.dataset.guideMarker=id;marker.style.left=Math.max(2,r.left+1)+"px";marker.style.top=Math.max(2,r.top+1)+"px";
    const row=add(sections[leftIds.has(id)?0:1],"div",null,"flight-guide-label");row.dataset.guideFor=id;
    add(row,"span",String(number),"guide-index");add(row,"span",title,"guide-copy");
  }
  const header=help.querySelector("header").getBoundingClientRect();
  const top=Math.max(0,header.bottom+4);
  sections[0].style.top=top+"px";
  sections[1].style.top=(portrait?top:Math.max(58,...["openAtlas","mobileTour","view"].map(uiRect).filter(Boolean).map(r=>r.bottom+7)))+"px";

 }
 function scheduleGuide(){doc.defaultView.requestAnimationFrame(()=>{if(help.open)drawGuide();});}
 doc.defaultView.addEventListener("resize",scheduleGuide);doc.defaultView.visualViewport?.addEventListener("resize",scheduleGuide);
 function renderPage(){
  const paged=mobile();nav.hidden=!paged;
  for(const [i,page] of pages.entries())page.hidden=paged&&i!==pageIndex;
  prev.disabled=pageIndex===0;next.disabled=pageIndex===pages.length-1;
  counter.textContent=(pageIndex+1)+" / "+pages.length;
  const more=phase==="startup-help"&&paged&&pageIndex+1<pages.length;
  get("closeFlightHelp").textContent=phase==="manual-help"?c.close:more?(italian?"Avanti":"Next"):c.next;
  contentHost.scrollTop=0;scheduleGuide();
 }
 prev.addEventListener("click",()=>{if(pageIndex>0){pageIndex--;renderPage();}});
 next.addEventListener("click",()=>{if(pageIndex+1<pages.length){pageIndex++;renderPage();}});
 new MutationObserver(()=>{if(help.open)renderPage();}).observe(doc.documentElement,{attributes:true,attributeFilter:["data-touch-flight"]});
 let phase=null;
 function readSkip(){try{return doc.defaultView.localStorage.getItem(guidePreference)==="1";}catch{return false;}}
 function openMode(){phase="mode";clear();dialog.showModal();get("flightModeTitle").focus();}
 function openHelp(manual){
  if(help.open||dialog.open)return;
  phase=manual?"manual-help":"startup-help";skip.checked=readSkip();
  get("closeFlightHelp").textContent=manual?c.close:c.next;
  pageIndex=0;renderPage();clear();help.showModal();get("flightHelpTitle").focus();scheduleGuide();
 }
 for(const button of dialog.querySelectorAll("[data-flight-mode]"))button.addEventListener("click",()=>{
  if(phase!=="mode")return;
  clear();selectMode(button.dataset.flightMode);dialog.close();phase=null;focusFlight();
 });
 dialog.addEventListener("cancel",e=>e.preventDefault());
 help.addEventListener("keydown",e=>{
  if(e.code==="Escape"||e.key==="Escape"){e.preventDefault();help.close();}
 });
 skip.addEventListener("change",()=>{
  try{doc.defaultView.localStorage.setItem(guidePreference,skip.checked?"1":"0");}catch{}
 });
 help.addEventListener("close",()=>{clear();layer.replaceChildren();help.removeAttribute("data-guide-visual");help.removeAttribute("data-guide-foot");get("flightHelpTitle").textContent=c.help;get("flightHelpTip").textContent=c.reopen;if(phase==="startup-help")openMode();else{phase=null;question.focus();}});
 get("closeFlightHelp").addEventListener("click",event=>{
  if(phase==="startup-help"&&mobile()&&pageIndex+1<pages.length){event.preventDefault();pageIndex++;renderPage();}
 });
 question.addEventListener("click",()=>openHelp(true));
 return {
  launch(){if(readSkip())openMode();else openHelp(false);},
  guideOpen:()=>help.open,
  footPreview:()=>help.open&&help.hasAttribute("data-guide-foot"),
  blocked:()=>phase!==null||dialog.open||help.open,
 };
}
