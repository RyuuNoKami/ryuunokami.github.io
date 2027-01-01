// Consume only events that hit the physical plancia. The rest of the canvas
// remains the usual flight/walk camera, and the autopilot keeps its own clock.
export function bindBridgeAtlas(canvas,atlas,{available,canUseKeyboard,hit,clear,confirmed,changed,dismiss}){
 let pointer=null,second=null,pinchDistance=0;
 const chart=()=>typeof atlas==="function"?atlas():atlas;
 const surface=canvas.parentElement??canvas;
 const onChart=e=>e.target===canvas||e.target?.closest?.(".orbital-name");
 const stop=e=>{e.preventDefault();e.stopImmediatePropagation();};
 function focus(value){
  const a=chart();
  if(!a||a.focused===value)return;
  a.setFocus(value);clear();if(value)canvas.focus({preventScroll:true});changed();
 }
 function release(){
  const ids=[pointer?.id,second?.id];pointer=second=null;pinchDistance=0;
  for(const id of ids)if(id!==undefined&&canvas.hasPointerCapture?.(id))canvas.releasePointerCapture(id);
 }
 function reset(){release();focus(false);}
 surface.addEventListener("pointerdown",e=>{
  if(!onChart(e)||!available()||e.button!==0||e.target!==canvas&&e.pointerType!=="touch")return;
  if(pointer){
   if(pointer.type!=="touch"||e.pointerType!=="touch"||second||!chart()?.focused)return;
   stop(e);pointer.moved=true;
   second={id:e.pointerId,x:e.clientX,y:e.clientY};
   pinchDistance=Math.max(12,Math.hypot(pointer.lastX-second.x,pointer.lastY-second.y));
   canvas.setPointerCapture(e.pointerId);
   return;
  }
  const target=hit(e.clientX,e.clientY)||(e.pointerType==="touch"&&chart()?.focused?"drag":null);
  if(!target){if(chart()?.focused)reset();return;}
  stop(e);
  focus(true);
  pointer={id:e.pointerId,type:e.pointerType,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,moved:false,target};
  canvas.setPointerCapture(e.pointerId);
 },true);
 canvas.addEventListener("pointermove",e=>{
  if(second&&(second.id===e.pointerId||pointer.id===e.pointerId)){
   stop(e);
   if(!available()){reset();return;}
   if(e.pointerId===second.id){second.x=e.clientX;second.y=e.clientY;}
   else{pointer.lastX=e.clientX;pointer.lastY=e.clientY;}
   const distance=Math.max(12,Math.hypot(pointer.lastX-second.x,pointer.lastY-second.y));
   chart().scale(Math.log(pinchDistance/distance));
   pinchDistance=distance;
   return;
  }
  if(pointer?.id!==e.pointerId){
   canvas.style.cursor=available()&&hit(e.clientX,e.clientY)?"pointer":"";
   return;
  }
  stop(e);
  if(!available()){reset();return;}
  if(Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)>4)pointer.moved=true;
  if(pointer.moved&&(pointer.target==="drag"||pointer.target.startsWith("body:")))
   chart().orbit(e.clientX-pointer.lastX,e.clientY-pointer.lastY);
  pointer.lastX=e.clientX;pointer.lastY=e.clientY;
 },true);
 canvas.addEventListener("pointerup",e=>{
  if(second&&(second.id===e.pointerId||pointer.id===e.pointerId)){stop(e);release();return;}
  if(pointer?.id!==e.pointerId)return;
  const {moved,target}=pointer;
  stop(e);release();
  if(!moved&&target&&available()){
   const p=hit(e.clientX,e.clientY);
   if(p===target||target.startsWith("body:")){
    const id=chart().act(target);
    if(id)confirmed(id);
    changed();
   }
  }
 },true);
 for(const name of ["pointercancel","lostpointercapture"])canvas.addEventListener(name,e=>{if(pointer?.id===e.pointerId||second?.id===e.pointerId)release();},true);
 canvas.addEventListener("pointerleave",()=>{canvas.style.cursor="";});
 surface.addEventListener("wheel",e=>{
  if(!onChart(e)||!chart()?.focused||!available()||e.ctrlKey)return;
  stop(e);chart().scale(Math.max(-.35,Math.min(.35,e.deltaY*(e.deltaMode ? .024 : .0022))));
 },{capture:true,passive:false});
 function togglePower(requireFacing=true){
  const a=chart();
  if(!available()||!canUseKeyboard(requireFacing)||!a)return false;
  release();focus(a.togglePower());return true;
 }
 window.addEventListener("keydown",e=>{
  if(!available()||e.metaKey||e.altKey||e.ctrlKey)return;
  const a=chart();if(!a)return;
  if(e.code==="KeyF"){
   if(!canUseKeyboard())return;
   stop(e);if(!e.repeat)togglePower();return;
  }
  if(!a.focused){if(e.code==="Escape")dismiss?.();return;}
  if(["KeyW","KeyA","KeyS","KeyD","KeyC","KeyV","KeyJ","Space"].includes(e.code)){reset();return;}
  if(!["Enter","Escape","ArrowLeft","ArrowRight","Equal","Minus","NumpadAdd","NumpadSubtract"].includes(e.code))return;
  if(e.code==="Enter"&&e.target instanceof Element&&e.target.closest("button,a"))return;
  stop(e);if(e.repeat&&["Enter","Escape"].includes(e.code))return;
  const id=a.keyboard(e.code,e.key);
  if(id)confirmed(id);
  else if(e.code==="Escape"&&!a.focused)dismiss?.();
  changed();
 },true);
 window.addEventListener("blur",reset);
 function choose(key){
  const a=chart();if(!available()||!a?.focused)return;
  const id=a.act(key);if(id)confirmed(id);changed();
 }
 return {reset,togglePower,choose};
}
