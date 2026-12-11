import { clamp, flightTuning } from "./simulation.js";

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
