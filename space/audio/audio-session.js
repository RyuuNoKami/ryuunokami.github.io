const storageKey="portfoliospace-sound";

export function readSoundPreferences(storage) {
  try {
    const saved=JSON.parse(storage.getItem(storageKey));
    return {effects:saved?.effects!==false,music:saved?.music!==false};
  } catch { return {effects:true,music:true}; }
}

export function createSoundSession(buttons,lang,page=document,env=window) {
  let prefs=readSoundPreferences({getItem:key=>env.localStorage.getItem(key)});
  let context,pending=false;
  const Constructor=env.AudioContext||env.webkitAudioContext;
  const names=lang==="it"?{effects:"Audio",music:"Musica"}:{effects:"Sound",music:"Music"};
  for(const [id,button] of Object.entries(buttons)){
    button.textContent=names[id];
    button.setAttribute("aria-label",names[id]);button.title=names[id];
    button.disabled=!Constructor;
    button.setAttribute("aria-pressed",String(Boolean(Constructor&&prefs[id])));
    button.addEventListener("click",event=>{
      prefs={...prefs,[id]:!prefs[id]};
      button.setAttribute("aria-pressed",String(prefs[id]));
      try { env.localStorage.setItem(storageKey,JSON.stringify(prefs)); } catch { /* Optional. */ }
      unlock(event);
    });
  }
  async function unlock(event){
    if(!event.isTrusted || page.hidden || !Constructor || pending ||
       (!prefs.effects&&!prefs.music) || context?.state==="running") return;
    if(env.navigator?.userActivation && !env.navigator.userActivation.isActive)return;
    if(event.type==="keydown" &&
       (event.ctrlKey||event.metaKey||event.altKey||event.repeat||event.key==="Escape"||
        (["Enter"," "].includes(event.key) && event.target?.closest?.("button,a")))) return;
    if(event.type==="pointerup" && event.target?.closest?.("#sound,#music")) return;
    pending=true;
    try {
      context??=new Constructor();
      if(context.state!=="running")await context.resume();
    } catch { /* Another trusted gesture can retry. */ }
    finally { pending=false; }
  }
  // Start without an extra dialog, but never attempt audible autoplay.
  for(const event of ["keydown","pointerup","click"])page.addEventListener(event,unlock,{passive:true});
  return {get context(){return context;}, enabled:id=>prefs[id]};
}
