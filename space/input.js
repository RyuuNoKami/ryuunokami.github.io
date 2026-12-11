import { bindTouchSticks, touchFlightAxes } from "./touch-flight.js?v=touch3";

export function bindInput(root, canvas, active, onView, onAlign, onFlightInput) {
  const pressed = new Set(), pointers = new Map(), toggle = new Set();
  let lookX = 0, lookY = 0, drag;
  const sticks=bindTouchSticks(root,active,onFlightInput);
  const heldButtons=root.querySelectorAll("[data-control]");
  const refreshButtons=()=>heldButtons.forEach(button=>button.toggleAttribute("data-held",toggle.has(button.dataset.control)||Array.from(pointers.values()).includes(button.dataset.control)));
  const handled = new Set(["KeyW","KeyS","KeyA","KeyD","KeyQ","KeyE","KeyF","KeyV","KeyR","KeyX","Space","ControlLeft","ControlRight","ShiftLeft","ShiftRight","ArrowLeft","ArrowRight","ArrowUp","ArrowDown"]);
  const clear = () => { pressed.clear(); pointers.clear(); toggle.clear(); sticks.clear(); refreshButtons(); drag = undefined; lookX = lookY = 0; };
  window.addEventListener("blur", clear);
  document.addEventListener("visibilitychange", clear);
  window.addEventListener("keydown", event => {
    if (!active() || event.altKey || event.metaKey || !handled.has(event.code)) return;
    if (event.code === "Space" && event.target instanceof Element && event.target.closest("button,a")) return;
    event.preventDefault();
    if(event.code==="KeyF" && event.repeat && !pressed.has("KeyF"))return;
    pressed.add(event.code);
    if (event.code !== "KeyV" && event.code !== "KeyR")onFlightInput();
    if (event.code === "KeyV" && !event.repeat) onView();
    if (event.code === "KeyR" && !event.repeat) onAlign();
  });
  window.addEventListener("keyup", event => pressed.delete(event.code));
  for (const button of root.querySelectorAll("[data-control]")) {
    const role = button.dataset.control;
    button.addEventListener("pointerdown", e => {
      if (!active() || e.button !== 0 || button.disabled) return;
      onFlightInput();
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
      if (active() && !button.disabled) {onFlightInput();toggle.add(role);refreshButtons();}
    });
    button.addEventListener("keyup", e => {
      if (e.code === "Space" || e.code === "Enter") {toggle.delete(role);refreshButtons();}
    });
    button.addEventListener("blur", () => {toggle.delete(role);refreshButtons();});
  }
  canvas.addEventListener("pointerdown", e => {
    if (!active() || drag || e.button !== 0 || e.pointerType==="touch") return;
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener("pointermove", e => {
    if (drag?.id !== e.pointerId) return;
    if(e.clientX!==drag.x || e.clientY!==drag.y)onFlightInput();
    lookX += (e.clientX - drag.x) * .004;
    lookY -= (e.clientY - drag.y) * .004;
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  for (const event of ["pointerup","pointercancel","lostpointercapture"]) {
    canvas.addEventListener(event, e => { if (drag?.id === e.pointerId) drag = undefined; });
  }
  const key = (...codes) => codes.some(c => pressed.has(c));
  const control = n => toggle.has(n) || Array.from(pointers.values()).includes(n);
  const axis = (pos, neg) => Number(pos) - Number(neg);
  return { clear, read() {
    const touch=touchFlightAxes(sticks.read("drive"),sticks.read("aim"));
    const keyboardSide=axis(key("KeyD"),key("KeyA"));
    const touchAssist=root.documentElement.hasAttribute("data-touch-flight") && !keyboardSide;
    const merge=(a,b)=>Math.max(-1,Math.min(1,a+b));
    const input = {
      ahead: control("boost") ? 1 : merge(axis(key("KeyW"),key("KeyS")),touch.ahead),
      side: merge(keyboardSide,touch.side),
      vertical: axis(key("Space"), key("ControlLeft","ControlRight")),
      turn: merge(axis(key("ArrowRight"),key("ArrowLeft")),touch.turn),
      tilt: merge(axis(key("ArrowUp"),key("ArrowDown")),touch.tilt),
      roll: axis(key("KeyE"), key("KeyQ")),
      boost: key("ShiftLeft","ShiftRight") || control("boost"),
      brake: key("KeyX") || control("brake"),
      scan: key("KeyF") || control("scan"),
      lookX, lookY, touchAssist,
    };
    lookX = lookY = 0;
    return input;
  } };
}
