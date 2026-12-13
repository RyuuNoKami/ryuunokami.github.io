import { clamp, flightTuning } from "../flight/simulation.js";

export function exhaustState(ship, intensity, dt) {
  const muted=ship.reversing||ship.braking;
  const throttle=muted?0:ship.throttle;
  const boost=ship.boosting&&!muted;
  const speed=Math.pow(clamp((ship.speed-.04)/(.5*flightTuning.cruise),0,1),.55);
  const target=muted?0:Math.max(speed,throttle,Number(boost));
  const next=target>intensity?Math.min(target,intensity+9*dt):Math.max(target,intensity-5*dt);
  const rate=muted?0:(boost?130:3.6+(55-3.6)*throttle)*next;
  const aura=muted?0:Math.max(.28*throttle,.2*speed,boost?clamp((.45+ship.speed/flightTuning.boost)*1.35,0,1):0);
  return {intensity:next,rate,aura,boost,throttle,muted};
}

// Defender guided burns come from the simulated engines, not the ship speed.
// During guide travel, the visible idle is separate from simulated thrust.
export function defenderExhaustState(ship, thrust, intensity, dt, transit=false) {
  if (thrust == null) return exhaustState(ship, intensity, dt);
  const throttle=clamp(thrust,0,1), boost=ship.boosting&&throttle>0;
  const target=throttle>0?Math.max(.32,Math.sqrt(throttle)):transit?.18:0;
  const next=target>intensity?Math.min(target,intensity+dt*11):Math.max(target,intensity-dt*7);
  return {intensity:next,boost,throttle,standby:transit&&throttle===0,muted:throttle===0&&!transit};
}
