// Reuse the desktop controls on touch; flight bindings and state stay shared.
export function createMobileHud(doc,lang,{clear=()=>{}}={}){
 const root=doc.documentElement,get=id=>doc.getElementById(id);
 const it=lang==="it",txt=(a,b)=>it?a:b;
 const cockpit=doc.querySelector(".cockpit"),header=cockpit.querySelector(".top"),actions=header.querySelector(".top-actions");
 const primary=doc.createElement("div"),utilities=doc.createElement("div"),left=doc.createElement("div"),rail=doc.createElement("div"),secondary=doc.createElement("div");
 left.className="mobile-hud-left";secondary.className="mobile-nav-secondary";
 primary.className="mobile-hud-primary";utilities.className="mobile-hud-utilities";rail.id="mobileContext";
 const group=(node,label)=>{node.setAttribute("role","group");node.setAttribute("aria-label",label);};
 group(primary,txt("Navigazione","Navigation"));group(utilities,txt("Audio e schermo","Audio and display"));
 group(rail,txt("Azioni disponibili","Available actions"));
 const compass=get("compass"),scan=get("scan"),audio=get("flightAudio"),leave=get("leaveWaypoint");
 const icon=(id,kind,label)=>{
  const node=get(id);
  node.classList.add("mobile-hud-icon");node.dataset.icon=kind;
  if(label){node.title=label;node.setAttribute("aria-label",label);}
  return node;
 };
 icon("back","back",txt("Torna al portfolio","Back to portfolio"));
 icon("openAtlas","orbit");
 const view=icon("view","view");
 icon("leaveWaypoint","route",txt("Torna al tour","Resume tour"));
 icon("align","heading",txt("Allinea alla rotta","Align to course"));
 icon("openFlightHelp","help",txt("Guida ai comandi","Flight controls"));
 icon("fullscreen","fullscreen");
 icon("flightAudioLabel","music",txt("Audio e musica","Audio and music"));
 audio.addEventListener("toggle",()=>{if(enabled&&audio.open)clear();});
 function close(){if(enabled&&audio.open)audio.open=false;}
 const position=(node,destination,before=null)=>{
  const bookmark=doc.createComment("desktop control");
  node.before(bookmark);
  return {node,destination,bookmark,before};
 };
 const positions=[
  position(get("back"),left,utilities),
  position(compass,header,actions),
  position(doc.querySelector(".telemetry.velocity"),secondary),
  position(get("align"),secondary),
  ...["openAtlas","mobileTour","view","leaveWaypoint"].map(id=>position(get(id),primary)),
  ...["flightAudio","fullscreen","openFlightHelp"].map(id=>position(get(id),utilities)),
  position(get("assetCredits"),get("flightHelp").querySelector("footer")),
  ...["walk","bridgeAtlasAction","bridgeTouchRoute","liftAction","launchShuttle","jump","approachLanding"].map(id=>position(get(id),rail))
 ];
 let enabled=false;
 function layout(){
  const touch=root.hasAttribute("data-touch-flight");
  if(touch===enabled)return;
  if(!touch)close();
  enabled=touch;
  if(touch){
   left.append(utilities);header.prepend(left);header.append(secondary);actions.append(primary);cockpit.append(rail);
   for(const {node,destination,before} of positions)destination.insertBefore(node,before);
  }else{
   for(const {node,bookmark} of positions)bookmark.after(node);
   primary.remove();left.remove();rail.remove();secondary.remove();
   scan.removeAttribute("data-available");
   leave.removeAttribute("data-mobile-unavailable");
  }
  labels(root.hasAttribute("data-walking"));
 }
 new MutationObserver(layout).observe(root,{attributes:true,attributeFilter:["data-touch-flight"]});
 layout();
 function labels(walking=false){
  const button=get("openAtlas");
  const label=walking?txt("Viaggio rapido","Fast travel"):txt("Atlante solare","Solar atlas");
  button.dataset.icon=walking?"travel":"orbit";button.setAttribute("aria-label",label);button.title=label;
  view.dataset.mobileLabel=txt("Vista","View");
  const action=enabled?txt("Cambia visuale","Change view"):view.textContent;
  view.setAttribute("aria-label",action);view.title=action;
 }
 return {
  close,labels,
  get menuOpen(){return enabled&&audio.open;},
  refresh({walking=false,shuttle=false,orbital=false,waypoint=false,scanReady=false}={}){
   if(!enabled)return;
   leave.toggleAttribute("data-mobile-unavailable",!waypoint||walking||shuttle);
   scan.toggleAttribute("data-available",!shuttle&&(walking||scanReady));
   if(orbital)close();
  },
 };
}
