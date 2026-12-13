// A critically damped steering servo. Mouse deltas ask for a modest turn;
// angular velocity catches up gradually and eases off after release.
const RESPONSE=3.9,SENSITIVITY=.66,MAX_QUEUED=.68;
export const MAX_MOUSE_TURN_RATE=.66;
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));

export function makeHeavyTurn(){return {pending:[0,0],rate:[0,0]};}

export function advanceHeavyTurn(state,dx,dy,dt){
 if(dt<=0)return [0,0];
 const requested=[dy*SENSITIVITY,-dx*SENSITIVITY];
 const decay=Math.exp(-RESPONSE*dt);
 return state.pending.map((previous,i)=>{
  const error=clamp(previous+requested[i],-MAX_QUEUED,MAX_QUEUED);
  const oldRate=state.rate[i];
  const slope=RESPONSE*error-oldRate;
  const leftover=(error+slope*dt)*decay;
  const next=clamp(error-leftover,-MAX_MOUSE_TURN_RATE*dt,MAX_MOUSE_TURN_RATE*dt);
  const rate=clamp((oldRate+RESPONSE*slope*dt)*decay,-MAX_MOUSE_TURN_RATE,MAX_MOUSE_TURN_RATE);
  state.pending[i]=error-next;
  state.rate[i]=rate;
  if(Math.abs(state.pending[i])<.00015&&Math.abs(rate)<.00065){
   state.rate[i]=0;state.pending[i]=0;
  }
  return next;
 });
}
