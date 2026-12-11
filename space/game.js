import { setupTouchFlight } from "./touch-flight.js?v=touch3";
import { signals, copy, language, createMissionRoute, freeScanTarget } from "./mission.js";
import { makeShip, aimAt, alignToward, hasSteering, moveShip, scanner, clamp, resetMotion } from "./simulation.js?v=touch3";
import { bindInput } from "./input.js?v=touch3";
import { createRenderer } from "./renderer.js";
import { createAudio } from "./audio.js";
import { createMusic } from "./music.js";
import { createSoundSession } from "./audio-session.js";
import { createDossierView } from "./dossier-view.js";
import { createHud } from "./hud.js";
import { createGuidedTour, wantsManualControl } from "./tour.js";
import { makeWorld, routeBodies, unitySpawn, unityDaysPerSecond } from "./unity-world.js";

export async function start() {
  const get = id => document.getElementById(id);
  const lang = language();
  const ui = copy[lang];
  document.documentElement.lang = lang;
  for (const id of ["back","boost","brake","scan","hint"]) get(id).textContent=({hint:ui.help,...ui})[id];
  get("back").href="../?lang="+lang;
  const canvas=get("flight");
  const modal=get("dossier"), finish=get("tourEnd");
  const dossierView=createDossierView(document,lang,ui);
  let external=true, exploring=false, freeTarget=null;
  const finishCopy=lang==="it"?
    ["Tour completato","Torna al portfolio","Esplora liberamente","Puoi tornare al portfolio oppure restare a bordo e riaprire i dossier in qualsiasi ordine."]:
    ["Tour complete","Return to the portfolio","Explore freely","Return to the portfolio or stay aboard and revisit dossiers in any order."];
  for(const [index,id] of ["tourEndTitle","tourReturn","tourExplore","tourEndBody"].entries()) {
    get(id).textContent=finishCopy[index];
  }
  get("tourReturn").href="../?lang="+lang;
  const tour=createGuidedTour();
  const tourButton=get("tour"), mobileTour=get("mobileTour"), tourStatus=get("tourStatus");
  get("assetCredits").textContent=lang==="it"?"Crediti":"Asset credits";
  const tourCopy=lang==="it"?["Tour guidato","Prendi il comando","Volo libero","Riprendi tour","Tour completato"]:
    ["Guided tour","Take control","Free flight","Resume tour","Tour complete"];
  function refreshTour(complete=false){
    tourStatus.textContent=complete&&!exploring?tourCopy[4]:tourCopy[tour.active?0:2];
    tourButton.textContent=tourCopy[tour.active?1:3];
    tourButton.hidden=tourButton.disabled=complete;
    mobileTour.hidden=mobileTour.disabled=complete;
    mobileTour.setAttribute("aria-pressed",String(tour.active));
    const autoLabel=lang==="it"?"Pilota automatico":"Autopilot";
    mobileTour.setAttribute("aria-label",autoLabel);
    mobileTour.title=autoLabel;
  }
  function setTour(active){
    tour.setActive(active);
    setAlign(false);
    alignButton.hidden=alignButton.disabled=active;
    refreshTour();
  }
  for(const button of [tourButton,mobileTour]) button.addEventListener("click",()=>setTour(!tour.active));
  const changeView=()=>{external=!external;get("view").setAttribute("aria-pressed",String(external));};
  get("view").setAttribute("aria-pressed","true");
  get("view").textContent=ui.camera;
  get("view").addEventListener("click",changeView);
  const alignButton=get("align");
  let aligning=false;
  const setAlign=value=>{
    aligning=value;
    alignButton.setAttribute("aria-pressed",String(value));
  };
  let input;
  const touch=setupTouchFlight(document,window,lang,()=>input?.clear());
  const active=()=>!modal.open&&!finish.open&&!missionBusy&&!touch.waiting();
  let missionBusy=false;
  const toggleAlign=()=>{
    if(active() && !alignButton.disabled) setAlign(!aligning);
  };
  alignButton.textContent=ui.align;
  alignButton.addEventListener("click",toggleAlign);
  input=bindInput(document,canvas,active,changeView,toggleAlign,()=>{
    if(tour.active)setTour(false);
  });
  const world=makeWorld();
  const route=signals.map(signal=>({ ...world.byId.get(routeBodies[signal.id]), ...signal }));
  const sound=createSoundSession({effects:get("sound"),music:get("music")},lang);
  const audio=createAudio(sound);
  const music=createMusic(sound);
  const renderer=await createRenderer(canvas,world);
  const ship=makeShip(), mission=createMissionRoute(route);
  ship.position=unitySpawn.slice();
  const hud=createHud(document,route,lang);
  let elapsed=0, previous=performance.now(), armed=true, day=0, reading;
  const targetInView=()=>exploring?freeTarget:mission.current;
  function refresh() {
    const target=targetInView();
    setAlign(false);
    if(mission.finished)tour.setActive(false);
    alignButton.hidden=alignButton.disabled=!target||tour.active;
    refreshTour(mission.finished);
    hud.choose(target,mission.completed,exploring);
    reading=target?scanner(ship,target,false,0,0):null;
  }
  function show(current) {
    input.clear();
    setAlign(false);
    resetMotion(ship);
    missionBusy=true;
    dossierView.open(current,routeBodies[current.id],route.indexOf(current),route.length);
  }
  aimAt(ship,mission.current.position);
  refresh();
  hud.update(renderer.render(ship,routeBodies[mission.current.id],external,0,false,tour.active),ship,mission.current,reading,tour.active);
  get("failure").hidden=true;
  touch.ready();
  canvas.addEventListener("webglcontextlost",()=>{
    input.clear();
    const fallback=get("failure");
    fallback.firstChild.textContent=lang==="it"?"Connessione alla grafica interrotta. ":"Graphics connection lost. ";
    fallback.hidden=false;
  },{once:true});
  function frame(now) {
    const dt=clamp((now-previous)/1000,0,.05);
    previous=now;
    if (active() && !mission.awaitingDossier) {
      const keys=input.read();
      if(!keys.scan) armed=true;
      day+=dt*unityDaysPerSecond;
      world.update(day);
      let current=targetInView();
      if(tour.active && wantsManualControl(keys))setTour(false);
      let autoScan=false;
      if(tour.active && current) autoScan=tour.update(ship,current,world.bodies,dt);
      else {
        if(aligning && hasSteering(keys))setAlign(false);
        if(aligning && current && alignToward(ship,current.position,dt))setAlign(false);
        moveShip(ship,keys,dt,world.bodies);
      }

      if(exploring) {
        const picked=freeScanTarget(ship,route,freeTarget,keys.scan&&armed&&elapsed>0);
        if(picked!==freeTarget) {
          freeTarget=current=picked;
          elapsed=0;
          setAlign(false);
          alignButton.hidden=alignButton.disabled=!current;
          hud.choose(current,mission.completed,true);
          reading=null;
        }
      }
      if(current) {
        reading=scanner(ship,current,autoScan || (keys.scan && armed),dt,elapsed);
        elapsed=reading.time;
        if(reading.complete && (exploring || mission.capture(current.id))) {
          elapsed=0;
          armed=false;
          audio.notifyScan();
          show(current);
        }
      }
    }
    const paused=modal.open||finish.open||touch.waiting();
    audio.update(ship,paused);
    music.update(ship,paused || (reading?.ratio??0)>0);
    const current=targetInView();
    const pose=renderer.render(ship,routeBodies[current?.id],external,dt,paused,tour.active);
    hud.update(pose,ship,current,reading,tour.active);
    requestAnimationFrame(frame);
  }
  function focusFlight(){
    const action=tour.active?(mobileTour.getClientRects().length?mobileTour:tourButton):get("scan");
    (action.getClientRects().length?action:get("hint")).focus({preventScroll:true});
  }
  modal.addEventListener("close",()=>{
    missionBusy=false;
    if(exploring) {
      freeTarget=null;
      refresh();
    } else if(mission.advance()) {
      refresh();
      if(mission.finished) {
        missionBusy=true;
        get("tourEndCount").textContent=String(route.length).padStart(2,"0")+" / "+String(route.length).padStart(2,"0");
        finish.showModal();
        get("tourEndTitle").focus({preventScroll:true});
        return;
      }
    }
    focusFlight();
  });
  finish.addEventListener("close",()=>{
    missionBusy=false;
    exploring=true;
    armed=false;
    input.clear();
    refresh();
    focusFlight();
  });
  requestAnimationFrame(frame);
}
