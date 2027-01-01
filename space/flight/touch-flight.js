const deadZone = .12;

export function stickVector(x,y,radius) {
  if (!(radius>0) || !Number.isFinite(x) || !Number.isFinite(y)) return {x:0,y:0,dx:0,dy:0};
  const length=Math.hypot(x,y);
  if (!length) return {x:0,y:0,dx:0,dy:0};
  const distance=Math.min(length,radius);
  const magnitude=Math.max(0,(distance/radius-deadZone)/(1-deadZone));
  return {x:x/length*magnitude,y:-y/length*magnitude,dx:x/length*distance,dy:y/length*distance};
}

// The mobile profile is deliberately separate from desktop input.
export function touchFlightAxes(drive,aim,{directStrafe=false}={}) {
  const curve=value=>value*(.35+.65*Math.abs(value));
  return {ahead:drive.y, side:(directStrafe?1:-1)*curve(drive.x), turn:.65*curve(aim.x), tilt:.65*curve(aim.y)};
}

export function bindTouchSticks(root,active,onFlightInput) {
  const sticks=new Map();
  for (const pad of root.querySelectorAll("[data-flight-stick]")) {
    const knob=pad.querySelector(".stick-knob");
    const id=pad.dataset.flightStick;
    let pointer, value={x:0,y:0};
    function clear() {
      const owned=pointer;
      pointer=undefined;
      value={x:0,y:0};
      knob.style.transform="";
      delete pad.dataset.engaged;
      if (owned!==undefined && pad.hasPointerCapture?.(owned)) {
        try { pad.releasePointerCapture(owned); } catch { /* Device disconnected. */ }
      }
    }
    function update(event) {
      const box=pad.getBoundingClientRect();
      const knobSize=knob.offsetWidth;
      const radius=Math.max(1,(Math.min(box.width,box.height)-knobSize)/2-5);
      const next=stickVector(event.clientX-box.left-box.width/2,event.clientY-box.top-box.height/2,radius);
      if ((next.x || next.y) && !(value.x || value.y)) onFlightInput();
      value={x:next.x,y:next.y};
      knob.style.transform="translate("+next.dx+"px,"+next.dy+"px)";
    }
    pad.addEventListener("pointerdown",event=>{
      if (!active() || pointer!==undefined || event.button!==0) return;
      event.preventDefault();
      pointer=event.pointerId;
      pad.setPointerCapture(pointer);
      pad.dataset.engaged="true";
      update(event);
    });
    pad.addEventListener("pointermove",event=>{
      if (event.pointerId!==pointer) return;
      if (active()) update(event); else clear();
    });
    for (const name of ["pointerup","pointercancel","lostpointercapture"]) {
      pad.addEventListener(name,event=>{if(event.pointerId===pointer)clear();});
    }
    sticks.set(id,{clear,read:()=>value});
  }
  return {
    clear:()=>sticks.forEach(stick=>stick.clear()),
    read:id=>sticks.get(id)?.read()??{x:0,y:0},
  };
}

export async function enterLandscape(page,screenRef) {
  if (!page.fullscreenElement) {
    if (typeof page.documentElement.requestFullscreen!=="function") return false;
    try { await page.documentElement.requestFullscreen(); } catch { return false; }
  }
  try { await screenRef?.orientation?.lock?.("landscape"); } catch { /* Rotation is optional in some browsers. */ }
  return Boolean(page.fullscreenElement);
}

export function setupTouchFlight(root,env,lang,onSuspend=()=>{}) {
  const get=id=>root.getElementById(id);
  const match=env.matchMedia("(pointer: coarse)");
  const android=/Android/i.test(env.navigator.userAgent);
  const gate=get("touchLaunch"), play=get("touchStart"), skip=get("touchSkip"), full=get("fullscreen"),
    note=get("rotateNote");
  const isTouch=()=>match.matches || (android && env.navigator.maxTouchPoints>0);
  const it=lang==="it";
  get("touchLaunchTitle").textContent=it?"Pronto al decollo?":"Ready for launch?";
  const launchCopy=()=>isTouch()?(it?"Per pilotare con due pollici, gioca in orizzontale.":"For two-thumb flying, play in landscape."):(it?"Puoi usare lo schermo intero oppure continuare nel browser.":"You can use fullscreen or continue in the browser.");
  get("touchLaunchText").textContent=launchCopy();
  get("aimStickLabel").textContent=it?"Visuale":"View";
  get("driveStickLabel").textContent=it?"Manovra":"Maneuver";
  get("aimStick").setAttribute("aria-label",it?"Levetta destra: visuale e virata":"Right stick: view and turn");
  get("driveStick").setAttribute("aria-label",it?"Levetta sinistra: spinta, retro e movimento laterale":"Left stick: thrust, reverse and lateral movement");
  play.textContent=it?"Avvia a schermo intero":"Launch fullscreen";
  skip.textContent=it?"Continua nel browser":"Continue in browser";
  let launched=false,ready=false,entering=false,denied=false,offer=false,onContinue=()=>{};
  function refresh() {
    const touch=isTouch();
    root.documentElement.toggleAttribute("data-touch-flight",touch);
    const waiting=ready&&offer&&!launched;
    if(waiting&&!gate.open){gate.hidden=false;gate.showModal();get("touchLaunchTitle").focus();}
    else if(!waiting){if(gate.open)gate.close();gate.hidden=true;}
    full.hidden=!ready || waiting || (!root.fullscreenEnabled && !root.fullscreenElement);
    get("touchLaunchText").textContent=launchCopy();
    const action=root.fullscreenElement ? (it?"Esci da schermo intero":"Exit fullscreen") : (it?"Schermo intero":"Fullscreen");
    full.setAttribute("aria-label",action); full.title=action;
    full.setAttribute("aria-pressed",String(Boolean(root.fullscreenElement)));
    root.documentElement.toggleAttribute("data-fullscreen-denied",!touch&&denied);
    note.textContent=denied
      ? (touch?(it?"Schermo intero non disponibile qui. Puoi ruotare il telefono o continuare così.":"Fullscreen is unavailable here. Rotate your phone or keep playing as is.")
        :(it?"Schermo intero non disponibile. Puoi continuare nel browser.":"Fullscreen is unavailable. You can continue in the browser."))
      : (it?"Ruota il telefono per più spazio.":"Rotate your phone for more room.");
  }
  function finishStartup(){if(launched)return;launched=true;refresh();onContinue();}
  async function go(startup=false) {
    if (entering) return;
    entering=true;
    // Invoke fullscreen in the original button gesture, before any await.
    const mobile=isTouch();
    try {
      if(mobile)denied=!await enterLandscape(root,env.screen);
      else {
        try { await root.documentElement.requestFullscreen();denied=!root.fullscreenElement; }
        catch { denied=true; }
      }
    } finally { entering=false; if(startup&&!launched)finishStartup();else refresh(); }
  }
  play.addEventListener("click",()=>go(true));
  skip.addEventListener("click",finishStartup);
  gate.addEventListener("cancel",event=>event.preventDefault());
  full.addEventListener("click",async()=>{
    if (root.fullscreenElement) {
      try { await root.exitFullscreen(); } catch { /* Browser exited already. */ }
    } else await go();
  });
  root.addEventListener("fullscreenchange",()=>{
    if (!root.fullscreenElement) {
      try { env.screen?.orientation?.unlock?.(); } catch { /* Browser owns orientation. */ }
    }
    onSuspend();
    refresh();
  });
  match.addEventListener?.("change",()=>{onSuspend();refresh();});
  env.screen?.orientation?.addEventListener?.("change",onSuspend);
  refresh();
  return { ready({showOffer=true,after=()=>{}}={}){offer=showOffer;onContinue=after;launched=!offer;ready=true;refresh();}, waiting:()=>ready&&offer&&!launched };
}
