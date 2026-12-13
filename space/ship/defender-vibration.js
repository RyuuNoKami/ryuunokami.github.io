const tau=Math.PI*2;
const wrap=t=>t%tau;
const clamp=t=>Math.max(0,Math.min(1,t));

export function makeDefenderVibration(){
 let primary=0,secondary=0,load=0,level=0;
 return function step({dt,thrust,boost,braking,view,reduced=false},offset){
  // Idle is independent of speed (the reactor runs even while parked).
  const targetLoad=clamp(.65*thrust+.45*Number(boost)+.19*Number(braking));
  load+=(targetLoad-load)*(-Math.expm1(-dt*(targetLoad>load?7:4.5)));
  const active=!reduced&&view!=="off";
  level+=(Number(active)-level)*(-Math.expm1(-dt*8));
  primary=wrap(primary+tau*(3.25+3.6*load)*dt);
  secondary=wrap(secondary+tau*(1.9+1.5*load)*dt);
  const amplitude=active?level*(.17+.83*load):0;
  // Metres. The distant chase camera needs more hull-relative travel than
  // a passenger looking at a console a metre away. No change in aim or roll.
  const scale=view==="chase"?.36:view==="seat"?.011:.0032;
  const amount=amplitude*scale;
  offset.set(amount*(.49*Math.sin(primary)+.28*Math.sin(secondary)),
   amount*(.64*Math.cos(primary)-.20*Math.cos(secondary)),
   amount*(.21*Math.sin(primary+secondary)));
  return {amplitude,load};
 };
}
