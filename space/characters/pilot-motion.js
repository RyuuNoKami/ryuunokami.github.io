import * as T from "three";

export const mannyClips=["Idle","Walk","Run","Jump","Fall","Land","Dash","WallJump"];
const repeat = new Set(["Idle","Walk","Run","Fall"]);

export function createPilotMotion(root, clips) {
 const mixer=new T.AnimationMixer(root);
 const manny=mannyClips.every(name=>clips.some(c=>c.name==="PilotManny"+name));
 const actions=new Map();
 for(const name of manny?mannyClips:["Idle","Walk"]){
  const clip=clips.find(c=>c.name===(manny?"PilotManny":"PilotQuaternius")+name);
  if(!clip?.tracks.length)throw Error("Clip pilota mancante: "+name);
  const a=mixer.clipAction(clip);
  a.setLoop(repeat.has(name)?T.LoopRepeat:T.LoopOnce,repeat.has(name)?Infinity:1);
  a.clampWhenFinished=!repeat.has(name);
  actions.set(name,a);
 }
 let state,action;
 function play(next,speed=1){
  if(!actions.has(next))next=next==="Idle"?"Idle":"Walk";
  const a=actions.get(next);
  if(state!==next){
   const old=action;
   state=next;action=a.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
   if(old){const blend=next==="Dash"?.07:next==="Land"?.09:.18;old.fadeOut(blend);a.fadeIn(blend);}
  }
  action.setEffectiveTimeScale(speed);
 }
 function reset(){mixer.stopAllAction();state=action=null;play("Idle");mixer.update(0);}
 reset();
 return {manny,play,reset,duration:name=>actions.get(name)?.getClip().duration??1,tick:dt=>mixer.update(dt),get time(){return action?.time??0;},
  get state(){return state;}, names:()=>Array.from(actions.values(),a=>a.getClip().name)};
}
