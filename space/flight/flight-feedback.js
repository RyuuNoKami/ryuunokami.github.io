const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
const ease=(from,to,dt,rate)=>from+(to-from)*(-Math.expm1(-dt*rate));

// Speed is measured relative to normal cruise, independent from accelerator
// or brake input. A stationary turn makes no streaks; inertial drift does.
export function advanceFlightFeedback(state,{speed,boost,dt,reduced=false}){
 if(reduced)return {streak:0,pullback:0};
 const relative=clamp(speed,0,2.4);
 const target=relative<=.004?0:.45*relative**.9;
 const streak=ease(state.streak,target,dt,target>state.streak?5.8:7.6);
 const pullback=ease(state.pullback,boost ? .135 : 0,dt,boost?6.7:5.5);
 return {streak:target===0&&streak<.004?0:streak,pullback:!boost&&pullback<.0002?0:pullback};
}
