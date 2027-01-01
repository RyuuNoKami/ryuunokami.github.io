import { bindTouchSticks, touchFlightAxes } from "./touch-flight.js?v=desktop-launch1";

export function bindInput(root, canvas, active, onView, onAlign, onFlightInput, directStrafe=()=>false, {mouseView=()=>"flight",onOrbit=()=>{},onPick=null,onFoot=()=>false,freeLook=()=>false,onFreeLook=()=>{},onCursorPause=()=>{},continuousPointer=()=>false,onLockedPick=()=>{},onPointerHint=()=>{}}={}) {
  const pressed = new Set(), pointers = new Map(), toggle = new Set();
  let lookX = 0, lookY = 0, drag, touchTap, mouse=null,cursorFree=false,captureRequested=false;
  const altHeld=new Set();
  const isAlt=code=>code==="AltLeft"||code==="AltRight";
  const sticks=bindTouchSticks(root,active,onFlightInput);
  const heldButtons=root.querySelectorAll("[data-control]");
  const refreshButtons=()=>heldButtons.forEach(button=>button.toggleAttribute("data-held",toggle.has(button.dataset.control)||Array.from(pointers.values()).includes(button.dataset.control)));
  const handled = new Set(["KeyW","KeyS","KeyA","KeyD","KeyQ","KeyE","KeyF","KeyV","KeyR","KeyX","Space","ControlLeft","ControlRight","ShiftLeft","ShiftRight","ArrowLeft","ArrowRight","ArrowUp","ArrowDown"]);
  function stopMouse(release=false){
    const id=drag?.id;drag=undefined;
    if(release&&id!==undefined&&canvas.hasPointerCapture?.(id))canvas.releasePointerCapture(id);
  }
  const isLocked=()=>document.pointerLockElement===canvas;
  const wantsCapture=()=>active()&&mouseView()!=="locked"&&continuousPointer()&&!cursorFree;
  const releasePointer=()=>{captureRequested=false;if(canvas.dataset.flightPointer==="requested")canvas.dataset.flightPointer="released";if(isLocked())document.exitPointerLock?.();};
  function requestCapture(){
    if(!wantsCapture())return false;
    if(isLocked())return true;
    if(canvas.dataset.flightPointer==="requested"){onPointerHint("pending");return false;}
    canvas.dataset.flightPointer="requested";captureRequested=true;
    const failure=()=>{if(captureRequested&&!isLocked()){captureRequested=false;canvas.dataset.flightPointer="unavailable";onPointerHint("unavailable");}};
    try{
      if(!canvas.requestPointerLock){failure();return false;}
      canvas.requestPointerLock()?.catch?.(failure);
      return true;
    }catch{failure();return false;}
  }
  function syncCapture(){if(!wantsCapture())releasePointer();}
  function pauseCursor(paused){
    if(cursorFree===paused)return;
    cursorFree=paused;mouse=null;lookX=lookY=0;stopMouse(true);
    canvas.removeAttribute("data-mouse-look");
    if(paused)releasePointer();
    onCursorPause(paused);
  }
  const clear = () => { mouse=null;touchTap=null; pressed.clear(); pointers.clear(); toggle.clear(); sticks.clear(); refreshButtons(); stopMouse(true); lookX = lookY = 0;canvas.removeAttribute("data-mouse-look");releasePointer(); };
  const lostFocus=()=>{altHeld.clear();pauseCursor(false);clear();releasePointer();};
  window.addEventListener("blur", lostFocus);
  document.addEventListener("visibilitychange", lostFocus);
  window.addEventListener("keydown", event => {
    if(isAlt(event.code)&&!event.ctrlKey&&!event.metaKey){
      if(active()&&mouseView()!=="locked"&&freeLook()){
        if(!event.target?.closest?.("input,textarea,select,[contenteditable=true]"))event.preventDefault();
        altHeld.add(event.code);pauseCursor(true);onPointerHint("released");
      }
      return;
    }
    if (!active() || event.altKey || event.metaKey || !handled.has(event.code)) return;
    if (event.code === "Space" && event.target instanceof Element && event.target.closest("button,a")) return;
    event.preventDefault();
    if(event.code==="KeyF" && event.repeat && !pressed.has("KeyF"))return;
    pressed.add(event.code);
    if (event.code !== "KeyV" && event.code !== "KeyR" && !event.code.startsWith("Shift"))onFlightInput();
    if (event.code === "KeyV" && !event.repeat) onView();
    if (event.code === "KeyR" && !event.repeat) onAlign();
  });
  window.addEventListener("keyup", event => {
    pressed.delete(event.code);
    if(isAlt(event.code)){altHeld.delete(event.code);pauseCursor(altHeld.size>0);}
  });
  for (const button of root.querySelectorAll("[data-control]")) {
    const role = button.dataset.control;
    button.addEventListener("pointerdown", e => {
      if (!active() || e.button !== 0 || button.disabled) return;
      if(role!=="boost")onFlightInput();
      button.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, role);
      refreshButtons();
    });
    for (const event of ["pointerup","pointercancel","lostpointercapture"]) {
      button.addEventListener(event, e => {pointers.delete(e.pointerId);refreshButtons();});
    }
    button.addEventListener("keydown", e => {
      if (e.code !== "Space" && e.code !== "Enter") return;
      e.preventDefault();
      if (active() && !button.disabled) {if(role!=="boost")onFlightInput();toggle.add(role);refreshButtons();}
    });
    button.addEventListener("keyup", e => {
      if (e.code === "Space" || e.code === "Enter") {toggle.delete(role);refreshButtons();}
    });
    button.addEventListener("blur", () => {toggle.delete(role);refreshButtons();});
  }
  canvas.addEventListener("contextmenu",event=>{
    if(wantsCapture()){event.preventDefault();onPointerHint(isLocked()?"locked":"released");}
    else if(active()&&mouseView()==="chase")event.preventDefault();
  });
  document.addEventListener("pointerlockchange",()=>{
    mouse=null;
    canvas.dataset.flightPointer=document.pointerLockElement===canvas?"locked":"released";
    if(isLocked()){
      stopMouse(true);
      if(!captureRequested||!wantsCapture())releasePointer();
      else captureRequested=false;
    }else{
      captureRequested=false;pressed.clear();lookX=lookY=0;canvas.removeAttribute("data-mouse-look");
      onPointerHint("released");
    }
  });
  document.addEventListener("pointerlockerror",()=>{
    if(captureRequested&&continuousPointer()&&!isLocked()){captureRequested=false;canvas.dataset.flightPointer="unavailable";onPointerHint("unavailable");}
  });
  canvas.addEventListener("click",event=>{
    if(!wantsCapture()||event.button!==0||event.altKey||event.pointerType==="touch")return;
    if(isLocked()){onLockedPick();return;}
    requestCapture();
  });
  canvas.addEventListener("pointerdown", e => {
    const view=mouseView();
    if(!active()||drag||view==="locked"||e.pointerType==="touch"||isLocked())return;
    // The click that acquires capture must not also select a planet.
    if(e.button===0&&!e.altKey&&wantsCapture()&&canvas.requestPointerLock&&canvas.dataset.flightPointer!=="unavailable")return;
    if(e.button!==0&&(e.button!==2||view!=="chase"||freeLook()))return;
    if(view==="chase")e.preventDefault();
    if(!cursorFree)canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,button:e.button,view,moved:false,orbit:view==="chase"&&e.button===0};
  });
  canvas.addEventListener("pointerleave",()=>{mouse=null;canvas.removeAttribute("data-mouse-look");});
  canvas.addEventListener("pointermove", e => {
    const useFree=e.pointerType!=="touch"&&active()&&mouseView()!=="locked"&&freeLook();
    if(cursorFree||useFree&&e.altKey&&!e.ctrlKey){
      canvas.removeAttribute("data-mouse-look");mouse=null;
      if(drag?.id===e.pointerId&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>=5)drag.moved=true;
      return;
    }
    canvas.toggleAttribute("data-mouse-look",useFree&&(!continuousPointer()||isLocked()));
    if(useFree){
      if(isLocked()){
        if(wantsCapture()&&(e.movementX||e.movementY))onFreeLook(e.movementX,e.movementY);
        return;
      }
      // After Alt or Esc, an unlocked desktop mouse is a real cursor, not flight input.
      // Only a browser that explicitly denied capture uses bounded free-look fallback.
      if(continuousPointer()&&canvas.dataset.flightPointer!=="unavailable"){mouse=null;return;}
      const point=[e.clientX,e.clientY];
      if(mouse){const dx=point[0]-mouse[0],dy=point[1]-mouse[1];if(dx||dy)onFreeLook(dx,dy);}
      mouse=point;
      if(drag?.id===e.pointerId&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>=5)drag.moved=true;
      return;
    }
    mouse=null;
    if(drag?.id!==e.pointerId)return;
    const mask=drag.button===2?2:1;
    if(!active()||!(e.buttons&mask)||mouseView()!==drag.view){stopMouse(true);return;}
    if(!drag.moved&&drag.button===0&&onPick&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return;
    drag.moved=true;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(dx||dy){
      if(drag.orbit)onOrbit(dx,dy);
      else {onFlightInput();lookX+=dx*.004;lookY-=dy*.004;}
    }
    drag.x=e.clientX;drag.y=e.clientY;
  });
  for(const event of ["pointerup","pointercancel","lostpointercapture"]){
    canvas.addEventListener(event,e=>{
      if(drag?.id!==e.pointerId)return;
      const tap=event==="pointerup"&&active()&&drag.button===0&&!drag.moved&&mouseView()===drag.view&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5;
      stopMouse();
      if(tap)onPick?.(e.clientX,e.clientY);
    });
  }

  // Touch navigation is a tap, not a steering gesture. Keep it separate
  // from mouse capture and from the two on-screen stick pointers.
  if(onPick){
    canvas.addEventListener("touchstart",e=>{
      const t=e.changedTouches[0];
      touchTap=active()&&e.touches.length===1&&mouseView()!=="locked"&&t
        ?{id:t.identifier,x:t.clientX,y:t.clientY,view:mouseView()}:null;
    },{passive:true});
    canvas.addEventListener("touchmove",e=>{
      if(!touchTap)return;
      const t=[...e.changedTouches].find(t=>t.identifier===touchTap.id);
      if(t&&Math.hypot(t.clientX-touchTap.x,t.clientY-touchTap.y)>=8)touchTap=null;
    },{passive:true});
    canvas.addEventListener("touchcancel",()=>{touchTap=null;},{passive:true});
    canvas.addEventListener("touchend",e=>{
      if(!touchTap)return;
      const {id,x,y,view}=touchTap;
      touchTap=null;
      const t=[...e.changedTouches].find(t=>t.identifier===id);
      if(t&&active()&&mouseView()===view&&Math.hypot(t.clientX-x,t.clientY-y)<8){
        if(e.cancelable)e.preventDefault();
        onPick(t.clientX,t.clientY);
      }
    });
  }
  const key = (...codes) => codes.some(c => pressed.has(c));
  const control = n => toggle.has(n) || Array.from(pointers.values()).includes(n);
  const axis = (pos, neg) => Number(pos) - Number(neg);
  return { clear, syncCapture, requestCapture, releasePointer, canCapture:wantsCapture, get cursorLocked(){return isLocked();}, get cursorFree(){return cursorFree;}, read() {
    const touch=touchFlightAxes(sticks.read("drive"),sticks.read("aim"),{directStrafe:directStrafe()});
    const keyboardSide=axis(key("KeyD"),key("KeyA"));
    const touchAssist=root.documentElement.hasAttribute("data-touch-flight") && !keyboardSide;
    const merge=(a,b)=>Math.max(-1,Math.min(1,a+b));
    const walking=onFoot();
    const input = {
      ahead: !walking&&control("boost") ? 1 : merge(axis(key("KeyW"),key("KeyS")),touch.ahead),
      side: merge(keyboardSide,touch.side),
      vertical: axis(key("Space"), key("ControlLeft","ControlRight")),
      turn: merge(axis(key("ArrowRight"),key("ArrowLeft")),touch.turn),
      tilt: merge(axis(key("ArrowUp"),key("ArrowDown")),touch.tilt),
      roll: axis(key("KeyE"), key("KeyQ")),
      boost: !walking&&(key("ShiftLeft","ShiftRight") || control("boost")),
      run: walking&&(key("ShiftLeft","ShiftRight") || control("boost")),
      jump: walking&&(key("Space") || control("scan")),
      brake: key("KeyX") || control("brake"),
      scan: key("KeyF") || control("scan"),
      lookX, lookY, touchAssist,
    };
    lookX = lookY = 0;
    return input;
  } };
}
