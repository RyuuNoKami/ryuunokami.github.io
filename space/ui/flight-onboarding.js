// Mode selection is per visit; only the automatic command guide is optional.
export const guidePreference="portfolio-space:skip-controls-v1";

const content={
 it:{
  mode:"Come vuoi esplorare?", intro:"Scegli chi tiene i comandi.",
  guided:"Tour guidato",guidedText:"La nave segue una rotta già impostata. Puoi prendere il comando quando vuoi.",
  free:"Esplorazione libera",freeText:"Parti senza rotta automatica e decidi tu dove andare.",
  back:"Torna al portfolio", help:"Comandi di bordo", close:"Torna al volo",
  skip:"Non mostrare automaticamente questa guida", reopen:"Puoi riaprirla in qualsiasi momento dal pulsante «?».",
  flight:"Ai comandi", foot:"A piedi sulla Defender", mouse:"Mouse", touch:"Su telefono o tablet",
  drive:"Allinea e avanza / arretra", strafeReal:"Spostamento laterale",strafe:"Virata laterale",
  up:"Sali / scendi",boost:"Boost della nave", brake:"Frena",scan:"Scansiona",
  camera:"Cambia camera",seat:"Alzati / siediti",portal:"Varco durante il tour",cursor:"Tieni premuto per liberare il cursore",land:"Vai alla navetta quando compare l’avviso",
  returnShuttle:"Salta alla Defender dalla navetta",
  aim:"Visuale libera, senza premere pulsanti",zoom:"Zoom esterno",move:"Muovi il mouse",wheel:"Rotellina",
  walk:"Cammina",run:"Corri tenendo premuto",jump:"Salta",pilot:"Prima persona / vista pilota", returnSeat:"Siediti vicino alla poltrona",projector:"Interagisci guardando la base da vicino",map:"Apri la mappa",
  touchText:"Levetta sinistra per muoverti, destra per la visuale. I pulsanti a schermo seguono la modalità.",
  touchFoot:"A piedi usa Corri e Salta al posto di Boost e Scansiona."
 },
 en:{
  mode:"How do you want to explore?",intro:"Choose who takes the controls.",
  guided:"Guided tour",guidedText:"The ship follows a planned route. Take over whenever you like.",
  free:"Free exploration",freeText:"Start without autopilot and pick your own destinations.",
  back:"Back to portfolio",help:"Flight controls",close:"Return to flight",
  skip:"Don't show this guide automatically",reopen:"You can always open it again with «?».",
  flight:"At the controls",foot:"On foot aboard the Defender",mouse:"Mouse",touch:"On phones and tablets",
  drive:"Align and move forward / reverse",strafeReal:"Move sideways",strafe:"Turn sideways",
  up:"Ascend / descend",boost:"Ship boost",brake:"Brake",scan:"Scan",
  camera:"Change camera",seat:"Stand / sit",portal:"Portal during the tour",cursor:"Hold to release the cursor",land:"Go to the shuttle when landing is offered",
  returnShuttle:"Jump back to the Defender from the shuttle",
  aim:"Free look, no mouse button needed",zoom:"Exterior zoom",move:"Move mouse",wheel:"Scroll wheel",
  walk:"Walk",run:"Hold to run",jump:"Jump",pilot:"First person / pilot view",returnSeat:"Sit when near the seat",projector:"Interact while near and facing the projector",map:"Open the map",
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
 if(real)rows(c.foot,[[["W","A","S","D"],c.walk],[["Shift"],c.run],[["Space"],c.jump],[["V"],c.pilot],[["F"],c.projector],[["M"],c.map],[["C"],c.returnSeat]]);
 const touch=add(contentHost,"section",null,"flight-help-touch");
 add(touch,"h3",c.touch);add(touch,"p",c.touchText);if(real)add(touch,"p",c.touchFoot);

 let fromButton=false;
 function readSkip(){try{return doc.defaultView.localStorage.getItem(guidePreference)==="1";}catch{return false;}}
 function openHelp(manual){
  if(help.open||dialog.open)return;
  fromButton=manual;skip.checked=readSkip();clear();help.showModal();get("flightHelpTitle").focus();
 }
 for(const button of dialog.querySelectorAll("[data-flight-mode]"))button.addEventListener("click",()=>{
  clear();selectMode(button.dataset.flightMode);dialog.close();
  if(!readSkip())openHelp(false);else focusFlight();
 });
 dialog.addEventListener("cancel",e=>e.preventDefault());
 help.addEventListener("keydown",e=>{
  if(e.code==="Escape"||e.key==="Escape"){e.preventDefault();help.close();}
 });
 skip.addEventListener("change",()=>{
  try{doc.defaultView.localStorage.setItem(guidePreference,skip.checked?"1":"0");}catch{}
 });
 help.addEventListener("close",()=>{clear();if(fromButton)question.focus();else focusFlight();});
 question.addEventListener("click",()=>openHelp(true));
 return {
  launch(){clear();dialog.showModal();get("flightModeTitle").focus();},
  blocked:()=>dialog.open||help.open,
 };
}
