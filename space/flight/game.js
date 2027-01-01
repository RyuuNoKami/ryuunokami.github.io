import { setupTouchFlight } from "./touch-flight.js?v=mobile-entry1";
import { signals, copy, language, createMissionRoute, freeScanTarget } from "./mission.js?v=terminal1";
import { makeShip, aimAt, alignToward, hasSteering, moveShip, scanner, clamp, resetMotion, forward, basis, steerAlongView, flightTuning } from "./simulation.js?v=flight-handoff1";
import { bindInput } from "./input.js?v=desktop-launch1";
import { makeMouseLook,cameraLocalToWorld } from "./mouse-look.js";
import { dragChaseOrbit } from "./chase-camera.js?v=orbit-invert1";
import { createRenderer } from "./renderer.js?v=mobile-hud1";
import { createAudio } from "../audio/audio.js";
import { createDefenderEngine } from "../audio/defender-audio.js";
import { createMusic } from "../audio/music.js";
import { createSoundSession } from "../audio/audio-session.js?v=hud-priority1";
import { createDossierView } from "../ui/dossier-view.js?v=terminal1";
import { createHud } from "../ui/hud.js?v=quiet-scan1";
import { createGuidedTour, wantsManualControl } from "./tour.js";
import { makeWorld, routeBodies, unitySpawn, unityDaysPerSecond } from "../solar/unity-world.js";
import { loadCatalog } from "../solar/solar-catalog.js";
import { loadTourDefender,defenderAvailable } from "../ship/defender-model.js?v=guide2";
import { bindBridgeAtlas } from "../atlas/bridge-atlas-input.js?v=touch-route1";
import { createRealTour,makeRealWorld,manualScale } from "./real-tour.js?v=globe-shuttle1";
import { makeRealRenderer } from "./real-tour-renderer.js?v=guide2";
import { renderSignal } from "../audio/space-signals.js";
import { createFlightOnboarding } from "../ui/flight-onboarding.js?v=guide2";
import { nearbyLanding } from "./landing-sites.js";
import { makeSolarClock } from "../solar/solar-motion.js";
import { createDeckMap } from "../ui/deck-map.js?v=multi-deck2";
import { createMobileHud } from "../ui/mobile-hud.js?v=reading1";
import { formatEarthMissionStep } from "./earth-mission-caption.js";
import { buildTourHudPresentation } from "./tour-hud-presentation.js";

export async function start() {
  const get = id => document.getElementById(id);
  const lang = language();
  const ui = copy[lang];
  const loading=get("flightLoading"),loadingStatus=get("flightLoadingStatus"),deck=document.querySelector(".cockpit");
  // Actual milestones only: module started, assets loaded, scene ready.
  function loadingStage(done, message) {
    loading.dataset.stage=String(done);
    get("flightLoadingProgress").value=done;
    get("flightLoadingCount").textContent=done+" / 3";
    if(message)loadingStatus.textContent=message;
  }
  loadingStage(1,lang==="it"?"Caricamento nave e sistema solare\u2026":"Loading the ship and solar system\u2026");
  get("flightLoadingBack").textContent=lang==="it"?"Torna al portfolio":"Return to the portfolio";
  get("flightLoadingBack").href="../?lang="+lang;
  let flightReady=false;
  document.documentElement.lang = lang;
  for (const id of ["boost","brake","scan","hint"]) get(id).textContent=({hint:ui.help,...ui})[id];
  const back=get("back"),backLabel=lang==="it"?"Torna al portfolio":"Return to the portfolio";
  back.href="../?lang="+lang;back.textContent=backLabel;back.title=backLabel;back.setAttribute("aria-label",backLabel);
  const canvas=get("flight"),skyTip=get("skyCourseTip"),audioMenu=get("flightAudio");
  document.addEventListener("pointerdown",e=>{if(audioMenu.open&&!audioMenu.contains(e.target))audioMenu.open=false;});
  audioMenu.addEventListener("keydown",e=>{if(e.key==="Escape"&&audioMenu.open){audioMenu.open=false;get("flightAudioLabel").focus();}});
  const modal=get("dossier"), finish=get("tourEnd");
  const dossierView=createDossierView(document,lang,ui);
  let external=true, exploring=false, freeTarget=null, waypoint=null, wasGuided=false, arrived=false;
  const cameraOrbit={yaw:0,pitch:0};
  const flightLook=makeMouseLook(),shuttleLook=makeMouseLook();
  let footMouse=[0,0],manualBearing=null,viewMoved=false;
  const helmForward=[0,Math.sin(.025),-Math.cos(.025)],chaseForward=[0,0,-1];
  const lookBase=()=>real?(external?chaseForward:helmForward):forward(ship);
  const legacyMouseTest=new URLSearchParams(location.search).has("legacyMouseTest");
  const finishCopy=lang==="it"?
    ["Tour completato","Torna al portfolio","Esplora liberamente","Puoi tornare al portfolio oppure restare a bordo e riaprire i dossier in qualsiasi ordine."]:
    ["Tour complete","Return to the portfolio","Explore freely","Return to the portfolio or stay aboard and revisit dossiers in any order."];
  for(const [index,id] of ["tourEndTitle","tourReturn","tourExplore","tourEndBody"].entries()) {
    get(id).textContent=finishCopy[index];
  }
  get("tourReturn").href="../?lang="+lang;
  let tour=createGuidedTour(),defender,walking=false,pilotCamera=false,real=false;
  let mission,bridgeInput,onboarding,deckMap,renderer,orbitalOpen=false;
  const tourButton=get("tour"), mobileTour=get("mobileTour"), tourStatus=get("tourStatus");
  tourStatus.closest(".tour-deck").setAttribute("aria-label",lang==="it"?"Modalità di volo":"Flight mode");
  get("assetCredits").textContent=lang==="it"?"Crediti":"Asset credits";
  function refreshTour(complete=false){
    const presentation=buildTourHudPresentation({lang,active:tour.active,complete,exploring,hasWaypoint:Boolean(waypoint),arrived,waypointName:waypoint&&!arrived?waypoint.name:undefined});
    tourStatus.textContent=presentation.status;
    get("leaveWaypoint").hidden=presentation.leaveWaypointHidden;
    tourButton.textContent=presentation.buttonLabel;
    tourButton.title=tourButton.textContent;
    tourButton.setAttribute("aria-label",tourButton.textContent);
    tourStatus.closest(".tour-deck").dataset.mode=presentation.mode;
    tourButton.hidden=tourButton.disabled=presentation.controlsUnavailable;
    mobileTour.hidden=mobileTour.disabled=presentation.controlsUnavailable;
    mobileTour.setAttribute("aria-pressed",presentation.mobilePressed);
    mobileTour.textContent=presentation.mobileLabel;
    mobileTour.setAttribute("aria-label",presentation.autoLabel);
    mobileTour.title=presentation.autoLabel;
  }
  function setTour(active){
    tour.setActive(active);
    manualBearing=null;
    setAlign(false);
    alignButton.hidden=alignButton.disabled=active;
    refreshTour(Boolean(mission?.finished&&!waypoint));
  }
  for(const button of [tourButton,mobileTour]) button.addEventListener("click",()=>{
    if(!tour.active&&exploring&&!waypoint&&!mission?.finished){chooseMode("guided");return;}
    setTour(!tour.active);
  });
  function chooseMode(mode){
    exploring=mode==="free";freeTarget=null;elapsed=0;armed=false;
    setTour(!exploring);refresh();
  }
  const atlasAction=get("bridgeAtlasAction"),touchRoute=get("bridgeTouchRoute"),touchTarget=get("bridgeTouchTarget");
  for(const [id,key,label] of [["bridgeTouchConfirm","confirm","Imposta rotta"],["bridgeTouchCancel","cancel","Annulla"]]){
    const button=get(id);if(lang==="it")button.textContent=label;
    button.addEventListener("click",()=>bridgeInput?.choose(key));
  }
  atlasAction.addEventListener("click",()=>{
    if(atlasAction.hidden)return;
    if(pilotCamera){pilotCamera=false;syncView();}
    bridgeInput?.togglePower(false);
  });
  let shuttleExternal=true,shuttleBoost=false;
  const touchMode=()=>document.documentElement.hasAttribute("data-touch-flight");
  const walkButton=get("walk"),jumpButton=get("jump"),liftAction=get("liftAction");
  const launchButton=get("launchShuttle"),hangarFlight=get("hangarFlight"),hangarStatus=get("hangarStatus"),dockButton=get("dockShuttle"),returnButton=get("shuttleReturn");
  const returnLabel=lang==="it"?"Salta alla Defender":"Jump to Defender";
  const returnHint=lang==="it"?"Mouse visuale · W/S allinea e muove · A/D laterale · Spazio/Ctrl quota · Shift boost · X frena · V vista · R salto alla Defender":"Mouse look · W/S align and move · A/D strafe · Space/Ctrl altitude · Shift boost · X brake · V view · R jump to Defender";
  const returnGate=get("shuttleReturnGate");
  let shuttleJump=null;
  const launchCopy=lang==="it"?["Lancia navetta","Uscita dall’hangar","Attraversamento del campo","Mouse: visuale · W/S: manovra la navetta","Attracca · F","Rientro nell’hangar","Allineamento al varco","Varco di rientro","Preparazione del volo","Rilievo terrestre non disponibile"]:["Launch shuttle","Leaving the hangar","Crossing the shield","Mouse: look · W/S: fly the shuttle","Dock · F","Returning to the hangar","Aligning with the shield","Docking corridor","Preparing flight","Earth terrain unavailable"];
  launchButton.textContent=launchCopy[0];dockButton.textContent=launchCopy[4];
  const localEarth=defenderAvailable();
  let triedEarth=false,earthHudSelected=false,dockInProgress=false,earthLoading=false,shuttleAnchor=null;
  function setDockPrompt(message,allowed=false,showReturn=false){
    hangarFlight.hidden=!message&&!showReturn;dockButton.hidden=!allowed||!!shuttleJump;returnButton.hidden=!showReturn||!!shuttleJump;
    const label=touchMode()?returnLabel:returnLabel+" · R";
    const dockLabel=touchMode()?(lang==="it"?"Attracca":"Dock"):launchCopy[4];
    if(dockButton.textContent!==dockLabel)dockButton.textContent=dockLabel;
    if(returnButton.textContent!==label)returnButton.textContent=label;
    if(hangarStatus.textContent!==message)hangarStatus.textContent=message;
  }
  function beginRecovery(handoff=false){
    if(!defender?.launchRecover?.(handoff))return false;
    dockInProgress=true;input?.clear();shuttleLook.reset();
    document.documentElement.setAttribute("data-hangar-launch","");setDockPrompt(launchCopy[5]);
    return true;
  }
  function requestDock(){
    if(shuttleJump)return false;
    if(renderer?.earthFlightActive?.()){
      if(renderer.earthReturning?.()||!renderer.earthDock())return false;
      input?.clear();setDockPrompt(launchCopy[6]);return true;
    }
    return !shuttleReturning()&&beginRecovery();
  }
  dockButton.addEventListener("click",requestDock);
  async function continueEarthFlight(){
    if(triedEarth||!renderer?.openEarthFlight||defender?.launchState?.()?.phase!=="clear")return;
    triedEarth=true;earthLoading=true;setDockPrompt(launchCopy[8]);
    try{
      await renderer.openEarthFlight(ship,()=>defender.launchState().phase==="clear",reason=>{
        earthHudSelected=false;
        if(reason==="jump")parkShuttleAfterJump();
        else beginRecovery(true);
      });
      if(renderer.earthFlightActive()){
        document.documentElement.removeAttribute("data-hangar-launch");
        get("hint").textContent=returnHint;
      }
    }catch(error){console.error("Earth flight unavailable",error);setDockPrompt(launchCopy[9]);}
    finally{earthLoading=false;}
  }
  const landingOffer=get("approachLanding"),landingAction=get("approachLandingAction");
  const landingTitle=get("approachLandingTitle");
  const landingCopy=lang==="it"?["Vai alla navetta","Lancia navetta"]:["Go to the shuttle","Launch shuttle"];
  const coarsePointer=matchMedia("(pointer: coarse)");
  const reducedLaunch=matchMedia("(prefers-reduced-motion: reduce)");
  const hangarActive=()=>{const p=defender?.launchState?.()?.phase;return p==="launch"||p==="clear"||p==="recovery";};
  const liftLabels=lang==="it"?{bridge:"Sali al ponte",hangar:"Scendi all’hangar",call:"Chiama ascensore",board:"Entra in ascensore",moving:"Ascensore in movimento",ride:"Usa ascensore"}:{bridge:"Go up to the deck",hangar:"Go down to the hangar",call:"Call elevator",board:"Enter elevator",moving:"Elevator in motion",ride:"Use elevator"};
  const walkLabel=lang==="it"?["Alzati","Siediti"]:["Leave seat","Sit down"];
  function syncView(){
    clearSkyTip();
    get("view").setAttribute("aria-pressed",String(walking?pilotCamera:external));
    get("view").textContent=walking?(pilotCamera?(lang==="it"?"Prima persona":"First person"):(lang==="it"?"Vista pilota":"Pilot view")):ui.camera;
    walkButton.hidden=!defender||external||(walking&&!defender.canSit());
    walkButton.textContent=walkLabel[Number(walking)];
    get("openAtlas").textContent=walking?(lang==="it"?"Viaggio rapido":"Fast travel"):(lang==="it"?"Atlante":"Atlas");
    mobileHud.labels(walking);
    walkButton.setAttribute("aria-pressed",String(walking));
    document.documentElement.toggleAttribute("data-walking",walking);
    get("boost").textContent=walking?(lang==="it"?"Corri":"Run"):ui.boost;
    get("scan").textContent=walking?(lang==="it"?"Salta":"Jump"):ui.scan;
    if(defender?.atlas?.focused){
      get("hint").textContent="";
      return;
    }
    get("hint").textContent=external
      ?(lang==="it"?"Mouse: visuale · W/S allinea e muove · Shift boost · V cambia vista"
        :"Mouse: look · W/S align and move · Shift boost · V change view")+
        (real?(lang==="it"?" · Rotellina zoom · J salto":" · Wheel zoom · J jump"):"")
      :walking
        ?(lang==="it"?"WASD cammina · Shift corri · Spazio salta · V vista pilota · C vicino alla poltrona · F interagisci":"WASD walk · Shift run · Space jump · V pilot view · C near the seat · F interact")
        :(lang==="it"?"Mouse: visuale · W/S allinea e muove · Shift boost · X freno · F scansiona · V cambia vista":"Mouse: look · W/S align and move · Shift boost · X brake · F scan · V change view")+(real?(lang==="it"?" · C alzati o siediti · J salto":" · C leave seat or sit · J jump"):"");
    if(!matchMedia("(pointer: coarse)").matches)get("hint").textContent+=walking
      ?(lang==="it"?" · Tieni Alt per il cursore":" · Hold Alt for cursor")
      :(lang==="it"?" · Clic per catturare il mouse · Alt o Esc libera":" · Click to capture mouse · Alt or Esc releases");
  }
  const changeView=()=>{
    if(renderer?.earthFlightActive?.()){renderer.earthToggleView();input?.clear();return;}
    if(shuttleFree()){
      if(!shuttleReturning()&&!earthLoading){shuttleExternal=!shuttleExternal;get("view").setAttribute("aria-pressed",String(shuttleExternal));input?.clear();}
      return;
    }
    if(tour.jumping||renderer?.overviewInMotion?.())return;
    bridgeInput?.reset();
    if(walking){pilotCamera=!pilotCamera;if(pilotCamera)defender.pilot.load();}
    else{external=!external;defender?.reset();}
    flightLook.reset();manualBearing=null;viewMoved=false;footMouse=[0,0];input?.clear();syncView();
  };
  function toggleWalk(){
    if(!defender||external||!active()||tour.jumping||renderer?.overviewInMotion?.()||(walking&&!defender.canSit()))return;
    bridgeInput?.reset();walking=!walking;pilotCamera=false;if(!walking)defender.reset();
    flightLook.reset();manualBearing=null;viewMoved=false;footMouse=[0,0];
    input?.clear();syncView();canvas.focus({preventScroll:true});
  }
  walkButton.addEventListener("click",toggleWalk);
  function useLift(){
    if(!walking||external||!active()||deckMap?.isOpen||tour.jumping||!defender?.interactLift?.())return false;
    bridgeInput?.reset();input?.clear();canvas.focus({preventScroll:true});
    return true;
  }
  liftAction.addEventListener("click",useLift);
  function flyShuttle(){
    if(!walking||external||!active()||deckMap?.isOpen||tour.jumping||!defender?.launchStart?.())return false;
    triedEarth=false;dockInProgress=false;shuttleExternal=true;shuttleBoost=false;
    shuttleAnchor=landingSiteInRange()?.id??null;
    setTour(false);resetMotion(ship);
    shuttleLook.reset();bridgeInput?.reset();input?.clear();document.exitPointerLock?.();
    document.documentElement.setAttribute("data-hangar-launch","");
    document.documentElement.removeAttribute("data-walking");
    get("boost").textContent=ui.boost;
    get("view").textContent=ui.camera;
    get("view").setAttribute("aria-pressed","true");
    mobileHud.labels(false);
    setDockPrompt(launchCopy[1]);
    canvas.focus({preventScroll:true});
    return true;
  }
  const landingSiteInRange=()=>real?nearbyLanding(ship.position,world.byId):null;
  function boardForLanding(){
    const site=landingSiteInRange();
    if(!site||!active()||tour.jumping||deckMap?.isOpen||renderer?.overviewInMotion?.())return false;
    if(walking&&defender.launchNear?.())return flyShuttle();
    if(!defender.shuttleState?.()?.launchReady||!defender.travel("hangar"))return false;
    setCourse(world.byId.get(site.id));
    external=false;walking=true;pilotCamera=false;
    flightLook.reset();footMouse=[0,0];bridgeInput?.reset();input?.clear();syncView();
    canvas.focus({preventScroll:true});
    return true;
  }
  landingAction.addEventListener("click",boardForLanding);
  function parkShuttleAfterJump(){
    defender.launchReset();external=false;walking=true;pilotCamera=false;
    flightLook.reset();footMouse=[0,0];manualBearing=null;viewMoved=false;
    document.documentElement.removeAttribute("data-shuttle-flying");
    finishRecovery();
  }
  function beginShuttleJump(){
    if(shuttleJump||!shuttleFree()||earthLoading||renderer?.earthDocking?.())return false;
    input?.clear();shuttleLook.reset();mobileHud.close();
    if(document.pointerLockElement===canvas)document.exitPointerLock?.();
    shuttleJump={elapsed:0,arrived:false};
    if(!reducedLaunch.matches){
      returnGate.style.setProperty("--gate-size","0");returnGate.style.setProperty("--gate-opacity","0");
      returnGate.hidden=false;
    }
    setDockPrompt("");
    return true;
  }
  function stepShuttleJump(dt){
    if(!shuttleJump)return;
    const reduced=reducedLaunch.matches,half=reduced?0:.38,total=reduced?0:.90;
    shuttleJump.elapsed+=dt;
    const ease=x=>{const n=Math.max(0,Math.min(1,x));return n*n*(3-2*n);};
    if(!shuttleJump.arrived&&shuttleJump.elapsed>=half){
      shuttleJump.arrived=true;
      if(renderer?.earthFlightActive?.())renderer.earthJumpToCarrier();
      else parkShuttleAfterJump();
    }
    if(shuttleJump.elapsed>=total){shuttleJump=null;returnGate.hidden=true;return;}
    const size=shuttleJump.arrived?1:Math.max(.018,ease(shuttleJump.elapsed/half));
    const opacity=shuttleJump.arrived?1-ease((shuttleJump.elapsed-half)/(total-half)):ease(shuttleJump.elapsed/.17);
    returnGate.style.setProperty("--gate-size",String(size));returnGate.style.setProperty("--gate-opacity",String(opacity));
  }
  function finishRecovery(){
    dockInProgress=false;shuttleAnchor=null;shuttleLook.reset();input?.clear();setDockPrompt("");
    document.documentElement.removeAttribute("data-hangar-launch");
    shuttleExternal=true;shuttleBoost=false;atlasAction.hidden=true;
    alignButton.textContent=ui.align;syncView();get("view").disabled=false;refresh();canvas.focus({preventScroll:true});
  }
  launchButton.addEventListener("click",flyShuttle);
  jumpButton.textContent=lang==="it"?"Salto":"Jump";
  function startJump(){if(real&&!walking&&active()&&!renderer?.overviewInMotion?.()&&tour.startJump()){bridgeInput?.reset();input?.clear();setAlign(false);}}
  jumpButton.addEventListener("click",startJump);
  window.addEventListener("keydown",event=>{
    if(!event.repeat&&event.code==="KeyF"&&hangarActive()&&requestDock()){event.preventDefault();return;}
    if(event.repeat||event.ctrlKey||event.altKey||event.metaKey||!active())return;
    if(event.code==="KeyM"&&mission){event.preventDefault();toggleMap();return;}
    if(orbitalOpen||renderer?.overviewInMotion?.()||deckMap?.isOpen)return;
    if(event.code==="KeyL"&&!landingOffer.hidden&&boardForLanding()){event.preventDefault();return;}
    if(event.code==="KeyF"&&(flyShuttle()||useLift())){event.preventDefault();return;}
    if(event.code==="KeyC"&&defender&&!external){event.preventDefault();toggleWalk();}
    if(event.code==="KeyJ"&&real){event.preventDefault();startJump();}
  });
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
  let lastSkyProbe=-Infinity;
  function clearSkyTip(){skyTip.hidden=true;canvas.removeAttribute("data-course-hover");}
  const canSelectSky=()=>active()&&!renderer?.overviewInMotion?.()&&!walking&&!tour.jumping;
  const touch=setupTouchFlight(document,window,lang,()=>input?.clear());
  const mobileHud=createMobileHud(document,lang,{clear:()=>input?.clear()});
  const flightAtlas=get("flightAtlas"),atlasFrame=get("atlasFrame");
  const isClassic=new URLSearchParams(location.search).get("scene")==="classic";
  get("openAtlas").textContent=lang==="it"?"Atlante":"Atlas";
  get("closeAtlas").textContent=lang==="it"?"Riprendi volo":"Resume flight";
  get("flightAtlasLabel").textContent=lang==="it"?"Sistema Solare / Atlante di bordo":"Solar System / Flight atlas";
  atlasFrame.title=get("flightAtlasLabel").textContent;
  const closeOrbital=get("exitOrbitalAtlas");
  closeOrbital.textContent=lang==="it"?"Chiudi atlante":"Close atlas";
  closeOrbital.title="M / Esc";
  function setOrbital(open){
    if(orbitalOpen===open)return;
    bridgeInput?.reset();input?.clear();clearSkyTip();
    orbitalOpen=open;renderer.setAtlasMode(open);
    document.documentElement.toggleAttribute("data-orbital-atlas",open);
    closeOrbital.hidden=!open;
    canvas.setAttribute("aria-label",open?(lang==="it"?"Atlante solare 3D":"3D solar atlas"):(lang==="it"?"Ponte di volo Defender":"Defender flight deck"));
    canvas.focus({preventScroll:true});
  }
  closeOrbital.addEventListener("click",()=>setOrbital(false));
  function toggleMap(){
    if(!mission||!active()||tour.jumping||walking&&defender?.liftState?.().passenger)return;
    if(real){
      if(walking){
        bridgeInput?.reset();input?.clear();
        // The walking/active guards above authorize the menu now; the radar may not have painted yet.
        if(deckMap?.toggle(true)===false)canvas.focus({preventScroll:true});
      }else setOrbital(!orbitalOpen);
      return;
    }
    if(!atlasFrame.hasAttribute("src"))atlasFrame.src="./atlas.html?embedded=1&v=orbit-invert1&lang="+lang;
    input?.clear();document.exitPointerLock?.();flightAtlas.showModal();
  }
  get("openAtlas").addEventListener("click",toggleMap);
  flightAtlas.addEventListener("close",()=>{input?.clear();get("openAtlas").focus();});
  const uiReady=()=>flightReady&&!shuttleJump&&!onboarding?.blocked()&&!flightAtlas.open&&!modal.open&&!finish.open&&!missionBusy&&!touch.waiting();
  const active=()=>uiReady()&&!hangarActive();
  let missionBusy=false;
  const toggleAlign=()=>{
    if(renderer?.earthFlightActive?.()||shuttleFree()){beginShuttleJump();return;}
    if(active() && !alignButton.disabled) setAlign(!aligning);
  };
  alignButton.textContent=ui.align;
  alignButton.addEventListener("click",toggleAlign);
  returnButton.addEventListener("click",toggleAlign);
  const shuttleFree=()=>defender?.launchState?.()?.phase==="clear";
  const shuttleReturning=()=>Boolean(defender?.launchState?.()?.returning);
  const lookAllowed=()=>!shuttleJump&&(renderer?.earthFlightActive?.()?!(renderer.earthReturning?.()||renderer.earthDocking?.())
    :!legacyMouseTest&&!shuttleReturning()&&(shuttleFree()||!tour.jumping&&(!walking||!defender?.atlas?.focused)));
  const flightInputActive=()=>uiReady()&&(!hangarActive()||shuttleFree()&&!earthLoading)&&!renderer?.overviewInMotion?.()&&!deckMap?.isOpen&&!audioMenu.open&&!mobileHud.menuOpen&&!defender?.atlas?.focused;
  const captureButton=get("captureMouse"),captureHint=get("mouseCaptureHint");
  let hintUntil=0;
  function showPointerHint(reason){
    if(coarsePointer.matches)return;
    const messages=lang==="it"?{
      released:"Mouse libero. Clicca sul volo o su Cattura mouse per pilotare.",
      pending:"Attendi la risposta del browser. Alt o Esc libera il mouse.",
      unavailable:"Cattura non disponibile: puoi muovere la visuale con il mouse. Riprova dal pulsante.",
      locked:"Mouse catturato. Alt o Esc libera il cursore."
    }:{
      released:"Mouse free. Click the flight view or Capture mouse to pilot.",
      pending:"Waiting for the browser. Alt or Esc releases the mouse.",
      unavailable:"Capture is unavailable: move the mouse to look around. Retry using the button.",
      locked:"Mouse captured. Alt or Esc releases the cursor."
    };
    captureHint.textContent=messages[reason]??messages.released;hintUntil=performance.now()+5000;if(input?.canCapture()||input?.cursorLocked)captureHint.hidden=false;
  }
  function refreshCapture(now){
    const visible=!touchMode()&&Boolean(input?.canCapture()||input?.cursorLocked);
    captureButton.hidden=!visible;
    const locked=Boolean(input?.cursorLocked);
    const label=lang==="it"?(locked?"Libera mouse":"Cattura mouse"):(locked?"Release mouse":"Capture mouse");
    if(captureButton.textContent!==label)captureButton.textContent=label;
    captureButton.setAttribute("aria-label",label);captureButton.title=label;
    captureButton.setAttribute("aria-pressed",String(locked));
    captureHint.hidden=!visible||now>hintUntil;
  }
  captureButton.addEventListener("click",()=>{
    if(input?.cursorLocked){input.releasePointer();showPointerHint("released");}
    else if(input?.requestCapture())canvas.focus({preventScroll:true});
  });
  audioMenu.addEventListener("toggle",()=>{if(audioMenu.open)input?.clear();});
  input=bindInput(document,canvas,flightInputActive,changeView,toggleAlign,()=>{
    if(tour.active&&!walking&&!tour.jumping&&!hangarActive())setTour(false);
  },()=>real,{
    mouseView:()=>tour.jumping||hangarActive()&&!shuttleFree()?"locked":shuttleFree()||external?"chase":"flight",
    freeLook:lookAllowed,
    continuousPointer:()=>!coarsePointer.matches&&(renderer?.earthFlightActive?.()
      ?!(renderer.earthDocking?.()||renderer.earthReturning?.()):!legacyMouseTest&&(shuttleFree()&&!shuttleReturning()&&!earthLoading||!walking&&!hangarActive()&&!orbitalOpen&&!tour.jumping)),
    onPointerHint:showPointerHint,
    onLockedPick:()=>{
      const point=latestPose?.flightAim;
      if(!point||!real||!canSelectSky()||shuttleFree())return;
      const r=canvas.getBoundingClientRect(),body=renderer.skyHit(r.left+point[0]*r.width,r.top+point[1]*r.height);
      if(body){clearSkyTip();setCourse(body);}
    },
    onCursorPause:paused=>{flightLook.setFrozen(paused);shuttleLook.setFrozen(paused);renderer?.earthFreezeAim?.(paused);footMouse=[0,0];},
    onFreeLook:(dx,dy)=>{
      if(renderer?.earthFlightActive?.())renderer.earthMouseLook(dx,dy);
      else if(shuttleFree())shuttleLook.move(dx,dy,forward(ship));
      else if(walking){footMouse[0]+=dx*.004;footMouse[1]-=dy*.004;}
      else{flightLook.move(dx,dy,lookBase());viewMoved=true;}
    },
    onOrbit:(dx,dy)=>dragChaseOrbit(cameraOrbit,dx,dy),
    onFoot:()=>walking&&!hangarActive(),
    onPick:(x,y)=>{if(real&&canSelectSky()){const body=renderer.skyHit(x,y);if(body){clearSkyTip();setCourse(body);}}},
  });
  const [baseWorld,localShip]=await Promise.all([
    isClassic?makeWorld():loadCatalog(),
    !isClassic&&defenderAvailable()&&new URLSearchParams(location.search).get("nave")!=="classica"?loadTourDefender():null,
  ]);
  loadingStage(2,lang==="it"?"Preparazione della scena 3D\u2026":"Preparing the 3D scene\u2026");
  defender=localShip;real=Boolean(defender);
  const clock=!isClassic&&baseWorld.motion?makeSolarClock(baseWorld.motion):null;
  if(clock)baseWorld.setTime(clock.seconds);
  const world=real?makeRealWorld(baseWorld):baseWorld;
  if(real){
    tour=createRealTour(world);external=true;
    document.documentElement.dataset.flightScale="real";
  }
  syncView();
  const solids=world.solid||world.bodies;
  const route=signals.map(signal=>{
    const body=world.byId.get(routeBodies[signal.id]);
    return {...body,...signal,get position(){return body.position;}};
  });
  const sound=createSoundSession({effects:get("sound"),music:get("music")},lang);
  const audio=createAudio(sound,document,{engine:!real});
  const defenderEngine=real?createDefenderEngine(sound):null;
  const music=createMusic(sound);
  renderer=real?await makeRealRenderer(canvas,world,defender,baseWorld,lang):await createRenderer(canvas,world);
  if(real)canvas.addEventListener("wheel",e=>{
    if(renderer.earthFlightActive?.()&&!e.ctrlKey){e.preventDefault();renderer.earthZoom(e.deltaY,e.deltaMode);return;}
    const chase=shuttleFree()?shuttleExternal&&!shuttleReturning():external&&active();
    if(!chase||renderer.overviewInMotion()||tour.jumping||e.ctrlKey)return;
    e.preventDefault();
    renderer.zoomBy(e.deltaY,e.deltaMode);
  },{passive:false});
  if(real){
    canvas.addEventListener("pointermove",e=>{
      if(e.pointerType==="touch"||e.buttons||input.cursorLocked||!canSelectSky()){clearSkyTip();return;}
      if(e.timeStamp-lastSkyProbe<85)return;
      lastSkyProbe=e.timeStamp;
      const body=renderer.skyHit(e.clientX,e.clientY);
      if(!body){clearSkyTip();return;}
      const r=canvas.getBoundingClientRect();
      skyTip.style.left=Math.max(112,Math.min(r.width-112,e.clientX-r.left))+"px";
      skyTip.style.top=(e.clientY-r.top+(e.clientY-r.top<60?28:-20))+"px";
      skyTip.textContent=(lang==="it"?"Imposta rotta: ":"Set course: ")+body.label;
      skyTip.hidden=false;canvas.setAttribute("data-course-hover","");
    });
    for(const name of ["pointerdown","pointerleave","pointercancel"])canvas.addEventListener(name,clearSkyTip);
  }
  const ship=makeShip();mission=createMissionRoute(route);
  if(real)ship.collisionRadius=Math.max(.025,defender.hullSpan*.00055);
  ship.position=(world.spawn||unitySpawn).slice();
  const hud=createHud(document,route,lang,{real});
  let elapsed=0, previous=performance.now(), armed=true, day=0, reading;
  const targetInView=()=>waypoint||(exploring?freeTarget:mission.current);
  const targetBody=current=>current?.navigationOnly?current.id:routeBodies[current?.id];
  const leave=get("leaveWaypoint");
  leave.textContent=lang==="it"?"Torna al tour":"Resume tour";
  leave.addEventListener("click",()=>{
    if(!waypoint)return;
    waypoint=null;arrived=false;elapsed=0;freeTarget=null;
    if(!real)tour.setActive(!wasGuided);
    tour.setActive(wasGuided&&!mission.finished);
    refresh();
  });
  function setCourse(body){
    if(!body||body.ephemerisAvailable===false||tour.jumping)return;
    if(tour.active&&targetInView()?.label===body.label)return;
    if(!waypoint)wasGuided=tour.active;
    waypoint={...body,navigationOnly:true,get position(){return body.position;}};
    arrived=false;elapsed=0;
    // A new Defender course changes guidance, not the current momentum.
    if(!real){resetMotion(ship);if(tour.active)tour.setActive(false);}
    manualBearing=null;
    tour.setActive(true);refresh();
  }
  window.addEventListener("message",e=>{
    if(real||e.origin!==location.origin||e.source!==atlasFrame.contentWindow||!flightAtlas.open||e.data?.type!=="portfolio-space-waypoint")return;
    const body=world.byName?.get(e.data.name);
    if(body){setCourse(body);flightAtlas.close();}
  });
  if(real){
    canvas.tabIndex=-1;
    canvas.removeAttribute("aria-hidden");
    canvas.setAttribute("aria-label",lang==="it"?"Ponte di volo Defender":"Defender flight deck");
    const confirmOrbitalRoute=id=>{setCourse(world.byId.get(id));if(orbitalOpen)setOrbital(false);};
    renderer.connectOverview({confirmed:confirmOrbitalRoute,changed:syncView});
    bridgeInput=bindBridgeAtlas(canvas,renderer.interactiveAtlas,{
      available:()=>!deckMap?.isOpen&&!tour.jumping&&active()&&(orbitalOpen||walking&&!pilotCamera&&!external),
      canUseKeyboard:renderer.canUseAtlas,
      hit:(x,y)=>renderer.panelHit(x,y),clear:()=>input.clear(),changed:syncView,
      confirmed:confirmOrbitalRoute,
      dismiss:()=>{if(orbitalOpen)setOrbital(false);}
    });
    deckMap=createDeckMap(document,defender,lang,id=>{
      if(!walking||tour.jumping||!active()||!defender.travel(id))return false;
      bridgeInput.reset();input.clear();syncView();queueMicrotask(()=>canvas.focus({preventScroll:true}));
      return true;
    });
  }
  function refresh() {
    const target=targetInView();
    setAlign(false);
    if(mission.finished&&!waypoint)tour.setActive(false);
    alignButton.hidden=alignButton.disabled=!target||tour.active;
    refreshTour(mission.finished&&!waypoint);
    hud.choose(target,mission.completed,exploring||Boolean(waypoint));
    reading=target?scanner(ship,target,false,0,0):null;
  }
  function playArrival(body){
    if(real&&sound.enabled("effects")&&sound.context?.state==="running"){
      renderSignal(sound.context,sound.context.destination,body.label,{level:.48});
    }
  }
  function show(current) {
    input.clear();
    setAlign(false);
    resetMotion(ship);
    missionBusy=true;
    dossierView.open(current,routeBodies[current.id],route.indexOf(current),route.length);
  }
  let latestPose;
  function render(current,now,dt,paused){
    const aim=!legacyMouseTest&&(shuttleFree()?shuttleLook.engaged:flightLook.engaged&&!walking)
      ?(shuttleFree()?shuttleLook.direction(forward(ship)):flightLook.direction(lookBase())):null;
    return latestPose=real?renderer.render(ship,current,external,walking,tour,now,dt,paused,cameraOrbit,pilotCamera,aim,shuttleExternal,shuttleBoost)
      :renderer.render(ship,targetBody(current),external,dt,paused,tour.active,cameraOrbit,aim);
  }
  aimAt(ship,mission.current.position);
  refresh();
  ship.motionSpeed=real?0:undefined;
  hud.update(render(mission.current,performance.now(),0,false),ship,mission.current,reading,tour.active);
  const flightTest=new URLSearchParams(location.search);
  function walkTest(x,z){
    if(!walking||!active()||!defender)return {ok:false};
    const {walk}=defender;
    for(let i=0;i<420;i++){
      const dx=x-walk.x,dz=z-walk.z,d=Math.hypot(dx,dz);
      if(d<.08)return {ok:true};
      const c=Math.cos(walk.yaw),s=Math.sin(walk.yaw),norm=Math.max(d,.08);
      defender.step({side:(dx*c-dz*s)/norm,ahead:-(dx*s+dz*c)/norm,lookX:0,lookY:0,turn:0,tilt:0,run:false,jump:false},.045);
    }
    return {ok:false,x:walk.x,y:walk.y,z:walk.z,blocked:defender.interiorState().blockedBy};
  }
  if(flightTest.has("test"))window.mainTourDebug=()=>({
    walkTest:flightTest.has("hangarTest")?walkTest:undefined,
    rollTest:flightTest.has("cabinTest")?roll=>{
      if(tour.active)setTour(false);
      ship.orientation=[0,0,Math.sin(roll/2),Math.cos(roll/2)];
      resetMotion(ship);
    }:undefined,
    positionNear:flightTest.has("hangarTest")?(id,longitude=0)=>{
      const planet=world.byId.get(id);
      setTour(false);resetMotion(ship);
      const angle=longitude*Math.PI/180,r=planet.radius+3800;
      ship.position=[planet.position[0]+r*Math.cos(angle),planet.position[1],planet.position[2]-r*Math.sin(angle)];
    }:undefined,
    finishLiftTest:flightTest.has("hangarTest")?()=>{
      for(let tick=0;tick<110&&defender.liftState()?.passenger;tick++){
        defender.step({side:0,ahead:0,lookX:0,lookY:0,turn:0,tilt:0,run:false,jump:false},.045);
      }
    }:undefined,
    departHangarTest:flightTest.has("hangarTest")?seconds=>{
      const direction=defender.launchCapture().forward.toArray();
      for(let t=0;t<Math.min(16,seconds);t+=.025)defender.launchPilot(direction,{ahead:1},.025);
      return defender.launchState();
    }:undefined,
    advanceHangarTest:flightTest.has("hangarTest")?target=>{
      if(defender.launchState().phase==="recovery"){
        for(let t=0;t<target&&defender.launchState().phase==="recovery";t+=.025)defender.launchAdvance(.025,reducedLaunch.matches);
        return defender.launchState();
      }
      for(let elapsed=defender.launchState().elapsed;elapsed<target;elapsed+=.025){
        defender.launchAdvance(Math.min(.025,target-elapsed),reducedLaunch.matches);
      }
      return defender.launchState();
    }:undefined,
    real,walking,pilotCamera,pilot:defender?.pilot.state(),external,guided:tour.active,exploring,boosting:ship.boosting,position:ship.position.slice(),speed:ship.speed,reversing:ship.reversing,
    ephemeris:clock?{seconds:clock.seconds,earth:world.byId.get("earth").position.slice(),moon:world.byId.get("moon").position.slice(),
      positions:Object.fromEntries(world.bodies.map(b=>[b.id,b.position.slice()]))}:null,
    orientation:ship.orientation.slice(),shipForward:forward(ship),viewAim:flightLook.direction(lookBase()),lookEngaged:flightLook.engaged,cursorFree:input?.cursorFree,shuttleAim:shuttleLook.direction(forward(ship)),shuttleLookEngaged:shuttleLook.engaged,cameraOrbit:{...cameraOrbit},steeringRate:ship.heavyTurn?.rate.slice(),
    target:targetInView()?.label,completed:mission.completed,
    targetRadius:targetInView()?.radius,targetPosition:targetInView()?.position?.slice(),
    advanceEarthReturnTest:renderer.advanceEarthReturnTest,placeEarthTest:renderer.placeEarthTest,advanceEarthTest:renderer.advanceEarthTest,earthFlight:renderer.earthFlightState?.()??null,orbitalOpen,deckMapOpen:deckMap?.isOpen,orbitalAtlas:renderer.overviewState?.()??null,
    atlas:defender?.atlas?.state(),canUseAtlas:renderer.canUseAtlas?.(),canSit:defender?.canSit(),panelPoint:renderer.panelPoint,skyPoint:renderer.skyPoint,waypoint:waypoint?.id,details:tour.details?.(),walk:defender?{...defender.walk}:null,interior:defender?.interiorState(),
    shuttleJump:shuttleJump?{...shuttleJump}:null,lift:defender?.liftState?.(),shuttle:defender?.shuttleState?.(),hangar:defender?.launchState?.(),jets:latestPose?.exhaust,nozzles:defender?.nozzles,hullYaw:defender?.heading,hullVisible:defender?.hull.visible,bridgeVisible:defender?.bridge.visible,
    chaseZoom:latestPose?.chaseZoom,speedFeedback:latestPose?.speedFeedback,vibration:latestPose?.vibration,localCamera:latestPose?.localCamera,localCameraRotation:latestPose?.localCameraRotation,cameraUp:latestPose?.up,engineAudio:defenderEngine?.state()
  });
  onboarding=createFlightOnboarding(document,{lang,real,selectMode:chooseMode,
    clear:()=>{input.clear();bridgeInput?.reset();clearSkyTip();document.exitPointerLock?.();},
    focusFlight:()=>{if(!touch.waiting())focusFlight();}
  });
  get("failure").hidden=true;
  loadingStage(3,lang==="it"?"Plancia pronta":"Flight deck ready");
  loading.hidden=true;deck.inert=false;deck.removeAttribute("aria-busy");flightReady=true;
  const options=new URLSearchParams(location.search),intro=!options.has("test")||options.has("intro");
  // The actual visit always offers fullscreen before Help and mode selection.
  // Test fixtures without intro keep their existing direct desktop entry.
  touch.ready({showOffer:intro||touchMode(),after:()=>{if(intro)onboarding.launch();else focusFlight();}});
  canvas.addEventListener("webglcontextlost",()=>{
    input.clear();
    const fallback=get("failure");
    fallback.firstChild.textContent=lang==="it"?"Connessione alla grafica interrotta. ":"Graphics connection lost. ";
    fallback.hidden=false;
  },{once:true});
  let guideWasFoot=false;
  function frame(now) {
    const wallDt=Math.max(0,(now-previous)/1000),dt=Math.min(.05,wallDt);
    previous=now;
    // Guide is a paused demonstration, not a change of seat, walker or tour.
    if(onboarding.guideOpen()){
      // Preserve the existing modal audio ducking even though simulation now stops early.
      const earthAudio=renderer?.earthFlightActive?.()?renderer.earthFlightAudio():null;
      const guideSound=earthAudio||(real?{...ship,speed:ship.motionSpeed}:ship);
      audio.update(guideSound,true);defenderEngine?.update(guideSound,{perspective:earthAudio?(earthAudio.external?"outside":"seat"):external||tour.jumping?"outside":walking?"bridge":"seat",walkX:defender?.walk.x,walkZ:defender?.walk.z,paused:true});music.update(guideSound,true);
      if(onboarding.footPreview()&&real){renderer.renderGuideFoot(ship);}
      else if(!renderer?.earthFlightActive?.()){render(targetInView(),now,0,true);}
      else if(guideWasFoot){renderer.earthFlightFrame(now,0,{});}
      guideWasFoot=onboarding.footPreview();
      requestAnimationFrame(frame);return;
    }
    guideWasFoot=false;
    if(clock){
      const nearby=real&&!tour.active&&!renderer?.earthFlightActive?.()?(shuttleAnchor??landingSiteInRange()?.id):null;
      const anchor=nearby?world.byId.get(nearby):null;
      const before=anchor?.position.slice();
      world.setTime(clock.step(wallDt<1?wallDt:0));
      if(anchor)ship.position=ship.position.map((v,i)=>v+anchor.position[i]-before[i]);
    }
    stepShuttleJump(dt);
    const shuttleLive=shuttleFree()&&!earthLoading;
    document.documentElement.toggleAttribute("data-shuttle-flying",shuttleLive);
    input.syncCapture();refreshCapture(now);
    if(renderer?.earthFlightActive?.()){
      get("view").disabled=Boolean(renderer.earthDocking?.()||renderer.earthReturning?.());
      mobileHud.refresh({shuttle:true});
      renderer.earthFlightFrame(now,dt,flightInputActive()?input.read():{});
      const shuttleAudio=renderer.earthFlightAudio(),flight=renderer.earthHud();
      if(shuttleAudio&&flight){
        audio.update(shuttleAudio,false);defenderEngine?.update(shuttleAudio,{perspective:shuttleAudio.external?"outside":"seat",paused:false});
        music.update(shuttleAudio,false);
        const dockTarget={name:"Defender",position:flight.target};
        if(!earthHudSelected){hud.choose(dockTarget,mission.completed,true);earthHudSelected=true;}
        alignButton.disabled=flight.docking;alignButton.hidden=false;
        alignButton.setAttribute("aria-pressed","false");
        if(alignButton.textContent!==returnLabel)alignButton.textContent=returnLabel;
        get("view").setAttribute("aria-pressed",String(shuttleAudio.external));
        const hint=flight.docking||shuttleJump?"":returnHint;
        if(get("hint").textContent!==hint)get("hint").textContent=hint;
        const stages=lang==="it"?{clearance:"Risalita",cruise:"Rientro in corso",approach:"Avvicinamento"}:{clearance:"Climbing",cruise:"Returning",approach:"Approach"};
        const hasHomeAim=Boolean(flight.homeAim);
        const missionStep=get("missionStep"),next=formatEarthMissionStep(flight.alt,lang,hasHomeAim,hasHomeAim?flight.homePhase:undefined);
        if(missionStep.textContent!==next)missionStep.textContent=next;
        hud.setFlightAim(flight.docking?null:flight.pose.flightAim);
        hud.update(flight.pose,{...shuttleAudio,position:flight.position},dockTarget,{surface:flight.range,displayRange:flight.range<1?Math.round(flight.range*1000)+" m":undefined,ratio:0,status:"far"},false);
        const prompt=flight.docking?launchCopy[6]:flight.homeAim?stages[flight.homePhase]:flight.canDock?launchCopy[7]:"";
        setDockPrompt(prompt,flight.canDock&&!flight.docking,!flight.docking);
      }
      requestAnimationFrame(frame);return;
    }
    flightLook.update(dt,reducedLaunch.matches);shuttleLook.update(dt,reducedLaunch.matches);
    if(dockInProgress&&defender.launchState().phase==="parked")finishRecovery();
    if(hangarActive()){
      defender.launchAdvance(dt,reducedLaunch.matches);
      const launch=defender.launchState();
      if(dockInProgress&&launch.phase==="parked")finishRecovery();
      else if(launch.phase==="clear"){
        const site=landingSiteInRange();
        if(site?.id==="earth"&&localEarth&&!triedEarth&&!launch.returning)void continueEarthFlight();
        if(!earthLoading){
          if(flightInputActive()){
            const keys=input.read(),axes=basis(ship);
            if(keys.turn||keys.tilt)shuttleLook.move(keys.turn*dt*330,-keys.tilt*dt*300,forward(ship));
            const dir=shuttleLook.direction(forward(ship));shuttleBoost=keys.boost&&!keys.brake;
            const dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0);
            defender.launchPilot?.([dot(dir,axes.right),dot(dir,axes.up),-dot(dir,axes.forward)],keys,dt);
            setDockPrompt((touchMode()?"":launchCopy[3]+" · ")+Math.round(launch.range)+" m",defender.launchCanRecover?.(),true);
          }
        }
      }else setDockPrompt(launch.phase==="recovery"?launchCopy[5]:launch.crossed?launchCopy[2]:launchCopy[1]);
    }
    if (active() && !mission.awaitingDossier) {
      const keys=renderer.overviewInMotion?.()||deckMap?.isOpen?{scan:false,boost:false}:input.read();
      if(!keys.scan) armed=true;
      day+=dt*unityDaysPerSecond;
      world.update(day);
      let current=targetInView();
      if(walking&&!tour.jumping&&!deckMap?.isOpen)defender.step({...keys,lookX:(keys.lookX??0)+footMouse[0],lookY:(keys.lookY??0)+footMouse[1]},dt);
      footMouse=[0,0];
      // A touch boost supplies forward thrust for manual flight; it must
      // not kick the guided tour out of auto just for using Boost.
      const steering=keys.boost&&tour.active?{...keys,ahead:0}:keys;
      if(tour.active&&!walking&&!tour.jumping&&wantsManualControl(steering))setTour(false);
      let autoScan=false;
      if(tour.active&&current)autoScan=tour.update(ship,current,solids,dt,!walking&&keys.boost);
      else {
        const flightKeys=walking?{}:{...keys};
        if(!walking&&flightLook.engaged&&!legacyMouseTest){
          const thrusting=Math.abs(flightKeys.ahead??0)>.04;
          if(thrusting)setAlign(false);
          let heading;
          if(real){
            // The camera is ship-local, but a steering command targets an inertial
            // bearing. Hold it until new deliberate mouse input or release of W/S.
            if(!thrusting)manualBearing=null;
            else if(!manualBearing||viewMoved){
              const aim=viewMoved?flightLook.targetDirection(lookBase()):flightLook.direction(lookBase());
              manualBearing=cameraLocalToWorld(aim,basis(ship));
            }
            heading=manualBearing??forward(ship);viewMoved=false;
          }else heading=flightLook.direction(forward(ship));
          flightKeys.ahead=steerAlongView(ship,heading,flightKeys.ahead,dt,{turnRate:real?.82:1.04,preserveRoll:real});
        }
        if(aligning&&hasSteering(flightKeys))setAlign(false);
        if(aligning&&current&&alignToward(ship,current.position,dt,undefined,{preserveRoll:real}))setAlign(false);
        moveShip(ship,real?{...flightKeys,travelScale:manualScale(ship,world),directStrafe:true,heavyMouse:external}:flightKeys,dt,solids);
      }
      if(real){
        const scale=manualScale(ship,world),cruise=scale*flightTuning.cruise;
        ship.motionSpeed=tour.active?(ship.boosting?ship.throttle*90:ship.throttle*37):Math.min(90,ship.speed/scale);
        ship.visualSpeed=ship.speed/((tour.active&&tour.details().cruiseSpeed)||cruise);
      }

      if(exploring&&!waypoint) {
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
      if(waypoint){
        reading=scanner(ship,waypoint,false,dt,0);
        if(autoScan&&!arrived){arrived=true;playArrival(waypoint);refreshTour();}
      } else if(current) {
        reading=scanner(ship,current,!walking&&!tour.jumping&&(autoScan||(keys.scan&&armed)),dt,elapsed);
        elapsed=reading.time;
        if(!renderer.overviewInMotion?.()&&!deckMap?.isOpen&&reading.complete && (exploring || mission.capture(current.id))) {
          elapsed=0;
          armed=false;
          audio.notifyScan();
          playArrival(current);
          show(current);
        }
      }
    }
    const paused=onboarding.blocked()||flightAtlas.open||modal.open||finish.open||touch.waiting();
    if(!skyTip.hidden&&!canSelectSky())clearSkyTip();
    const soundShip=real?{...ship,speed:ship.motionSpeed}:ship;
    audio.update(soundShip,paused);
    defenderEngine?.update(soundShip,{
      perspective:external||tour.jumping?"outside":walking?"bridge":"seat",
      walkX:defender?.walk.x,walkZ:defender?.walk.z,paused,
    });
    music.update(soundShip,paused || (reading?.ratio??0)>0);
    if(real){
      const detail=tour.details();
      jumpButton.hidden=walking||!tour.canJump;
      get("view").disabled=tour.jumping||hangarActive()&&(!shuttleLive||shuttleReturning());
      atlasAction.hidden=!touchMode()||!walking||!active()||deckMap.isOpen||renderer.overviewInMotion?.()||!renderer.canUseAtlas(false);
      const selection=defender.atlas?.selection;
      touchRoute.hidden=!touchMode()||!walking||!active()||deckMap.isOpen||renderer.overviewInMotion?.()||!defender.atlas?.focused||!selection;
      if(!touchRoute.hidden&&touchTarget.textContent!==selection)touchTarget.textContent=selection;
      const atlasLabel=defender.atlas?.powered?(lang==="it"?"Spegni atlante":"Turn atlas off"):(lang==="it"?"Accendi atlante":"Turn atlas on");
      if(atlasAction.textContent!==atlasLabel)atlasAction.textContent=atlasLabel;
      walkButton.disabled=tour.jumping;
      walkButton.hidden=external||(walking&&!defender.canSit());
      const lift=walking&&!external&&!tour.jumping&&!deckMap.isOpen&&active()?defender.liftPrompt?.():null;
      liftAction.hidden=!lift;
      liftAction.disabled=lift==="moving"||lift==="board";
      if(lift){const label=liftLabels[lift]??liftLabels.ride; if(liftAction.textContent!==label)liftAction.textContent=label;}
      launchButton.hidden=!walking||external||tour.jumping||!active()||deckMap.isOpen||!defender.launchNear?.();
      if(!launchButton.hidden){
        const label=(touchMode()?"":"F · ")+(lang==="it"?"Sgancia":"Launch");
        if(launchButton.textContent!==label)launchButton.textContent=label;
        const accessible=launchCopy[0]+(touchMode()?"":" (F)");
        if(launchButton.getAttribute("aria-label")!==accessible){launchButton.setAttribute("aria-label",accessible);launchButton.title=accessible;}
      }
      deckMap.update(walking&&!tour.jumping&&!hangarActive(),now);
      const site=landingSiteInRange();
      landingOffer.hidden=walking||!active()||tour.jumping||orbitalOpen||renderer.overviewInMotion?.()||deckMap.isOpen||
        !defender.shuttleState?.()?.launchReady||!site;
      if(!landingOffer.hidden){
        const title=site.title[lang]??site.title.en;
        if(landingTitle.textContent!==title)landingTitle.textContent=title;
        const atShuttle=Boolean(walking&&defender.launchNear?.());
        const touch=touchMode(),short=atShuttle?(lang==="it"?"Sgancia":"Launch"):(lang==="it"?"Navetta":"Shuttle");
        const shortcut=atShuttle?"F":"L";
        const label=touch?short:shortcut+" · "+short;
        const accessible=landingCopy[Number(atShuttle)]+(touch?"":" ("+shortcut+")")+" — "+title;
        if(landingAction.textContent!==label)landingAction.textContent=label;
        if(landingAction.getAttribute("aria-label")!==accessible){landingAction.setAttribute("aria-label",accessible);landingAction.title=accessible;}
      }
      tourButton.disabled=tour.jumping||mission.finished&&!waypoint;
      mobileTour.disabled=tourButton.disabled;
      if(detail.blocked)tourStatus.textContent=lang==="it"?"Rotta non disponibile · prendi il comando":"Route unavailable · take control";
    }
    if(flightAtlas.open){hud.setFlightAim(null);requestAnimationFrame(frame);return;}
    const current=targetInView();
    const pose=render(current,now,dt,paused);
    document.documentElement.toggleAttribute("data-orbital-atlas",Boolean(renderer.overviewInMotion?.()));
    hud.setFlightAim(paused&&!shuttleFree()?null:pose?.flightAim);
    if(shuttleLive){
      const {range:meters,speed}=defender.launchState();
      const destination={name:"Defender",position:ship.position};
      hud.update(pose,{...ship,speed:speed/1000,boosting:shuttleBoost},destination,{surface:meters/1000,displayRange:Math.round(meters)+" m",ratio:0,status:"far"},false);
      if(get("compassTarget").textContent!=="Defender")get("compassTarget").textContent="Defender";
    }else hud.update(pose,ship,current,reading,tour.active);
    mobileHud.refresh({walking:walking&&!hangarActive(),shuttle:hangarActive(),orbital:Boolean(renderer.overviewInMotion?.()),waypoint:Boolean(waypoint),
      scanReady:!waypoint&&!tour.jumping&&Boolean(current&&reading&&(reading.status==="ready"||reading.ratio>0))});
    requestAnimationFrame(frame);
  }
  function focusFlight(){
    if(real){canvas.focus({preventScroll:true});return;}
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
