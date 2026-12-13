import {advanceHeavyTurn,makeHeavyTurn} from "../ship/defender-steering.js";

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const DEG = Math.PI / 180;
const AXES = [[1,0,0],[0,1,0],[0,0,-1]];
const COLLISION_RADIUS = 1.1;
const COLLISION_SKIN = .012;
export const flightTuning = Object.freeze({
  // Match Unity's control relationships and drag; fit acceleration and top speed
  // to the web scene's units and short interplanetary flight times.
  thrust:14, strafe:14*24/38, vertical:14*24/38,
  cruise:18, boost:90, boostAcceleration:4.8, drag:.35, brake:3.5,
  pitch:85*DEG, yaw:95*DEG, roll:115*DEG,
  strafeYaw:28*DEG, strafeBank:45*DEG, angularDrag:5.5, maxAngular:95*DEG,
});
const zero = () => [0,0,0];
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub = (a,b) => a.map((v,i)=>v-b[i]);
const add = (a,b) => a.map((v,i)=>v+b[i]);
const mul = (a,s) => a.map(v=>v*s);
const length = a => Math.hypot(...a);
const normal = a => mul(a,1/Math.max(1e-8,length(a)));
const cap = (a,max) => mul(a,Math.min(1,max/Math.max(1e-8,length(a))));
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const axisAngle = (i,a) => [0,1,2].map(n=>n===i?Math.sin(a/2):0).concat(Math.cos(a/2));

function quaternion(a,b) {
  const [x,y,z,w]=a,[X,Y,Z,W]=b;
  return [w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z];
}
function orient(q,v) {
  const axis=q.slice(0,3);
  const t=mul(cross(axis,v),2);
  return add(v,add(mul(t,q[3]),cross(axis,t)));
}
export function basis(ship) {
  const [right,up,forward]=AXES.map(axis=>orient(ship.orientation,axis));
  return {right,up,forward};
}
export function forward(ship) { return orient(ship.orientation,AXES[2]); }

export function makeShip() {
  const ship={position:zero(),orientation:[0,0,0,1]};
  resetMotion(ship);
  return ship;
}
export function resetMotion(ship) {
  Object.assign(ship,{velocity:zero(),angular:zero(),speed:0,throttle:0,boosting:false,reversing:false,braking:false,maneuver:0,heavyTurn:undefined});
}

function orientationAlong(ship, [x,y,z]) {
  if(Math.hypot(x,y,z)<1e-4) return ship.orientation;
  const yaw=Math.atan2(x,-z),pitch=Math.atan2(y,Math.hypot(x,z));
  return quaternion(axisAngle(1,-yaw),axisAngle(0,pitch));
}

export function aimAt(ship, point) {
  ship.orientation=orientationAlong(ship,sub(point,ship.position));
  ship.angular=zero();
  ship.heavyTurn=undefined;
}

// Limit the turn speed and keep inertial drift in world space while the nose turns.
export function alignToward(ship, point, dt, turnRate=flightTuning.yaw, options) {
  return alignHeading(ship,sub(point,ship.position),dt,turnRate,options);
}

export function alignHeading(ship, direction, dt, turnRate=flightTuning.yaw,{preserveRoll=false}={}){
  const from=ship.orientation;
  const local=basis(ship);
  let to;
  if(preserveRoll){
    // Rotate only the nose. An absolute yaw/pitch would also try to level
    // the ship against world Y, even when it already faces the right way.
    if(length(direction)<1e-8)return true;
    const target=normal(direction),side=cross(local.forward,target);
    const sine=length(side),cosine=clamp(dot(local.forward,target),-1,1);
    if(sine<1e-10&&cosine>0)return true;
    const axis=sine>1e-10?normal(side):local.up;
    const half=Math.atan2(sine,cosine)/2;
    to=normal(quaternion(mul(axis,Math.sin(half)).concat(Math.cos(half)),from));
  }else to=orientationAlong(ship,direction);
  let cosine=from.reduce((total,x,i)=>total+x*to[i],0);
  if(cosine<0){to=mul(to,-1);cosine=-cosine;}
  const halfAngle=Math.acos(clamp(cosine,0,1));
  const step=Math.max(0,dt)*turnRate/2;
  const drift=[local.right,local.up,local.forward].reduce((world,axis,i)=>add(world,mul(axis,ship.velocity[i])),zero());
  const done=halfAngle<=step || halfAngle<1e-6;
  if(done)ship.orientation=to;
  else if(step>0)ship.orientation=normal(add(mul(from,Math.sin(halfAngle-step)),mul(to,Math.sin(step))));
  const {right,up,forward}=basis(ship);
  ship.velocity=[dot(drift,right),dot(drift,up),dot(drift,forward)];
  ship.angular=zero();
  ship.heavyTurn=undefined;
  return done;
}

// Look direction is only applied while thrust is requested. Turning preserves
// existing world-space drift, and the engines ease in as the nose aligns.
export function steerAlongView(ship,direction,ahead,dt,{turnRate=.82,preserveRoll=false}={}){
 const demand=Math.abs(ahead)>.04;
 ship.viewTurn=(ship.viewTurn??0)+((demand?1:0)-(ship.viewTurn??0))*(1-Math.exp(-Math.max(0,dt)*5.5));
 if(!demand)return ahead;
 const error=Math.acos(clamp(dot(forward(ship),direction),-1,1));
 alignHeading(ship,direction,dt,Math.min(turnRate*ship.viewTurn,.18+error*2.6),{preserveRoll});
 const alignment=clamp(dot(forward(ship),direction),0,1);
 return ahead*alignment*alignment;
}

// The virtual tour steers the same colliding ship. Keep real position and drift
// so handing control back to the visitor never snaps or teleports the craft.
export function moveShipOnGuide(ship,goal,look,objects,dt,speedLimit){
  if(dt<=0)return;
  const previous=basis(ship);
  const drift=[previous.right,previous.up,previous.forward]
    .reduce((acc,axis,i)=>add(acc,mul(axis,ship.velocity[i])),zero());
  const offset=sub(goal,ship.position), remaining=length(offset);
  const desired=mul(normal(offset),Math.min(speedLimit,remaining*1.65,Math.sqrt(19*remaining)));
  const velocity=add(drift,cap(sub(desired,drift),(speedLimit>0?14:22)*dt));
  const applied=moveAndSlide(ship.position,mul(velocity,dt),objects);
  ship.position=applied.position;
  alignToward(ship,look,dt,.76);
  const {right,up,forward}=basis(ship),v=mul(applied.travel,1/dt);
  const speed=length(v);
  Object.assign(ship,{
    velocity:[dot(v,right),dot(v,up),dot(v,forward)],speed,
    throttle:speedLimit>0?clamp(length(desired)/37,0,1):0,
    boosting:speedLimit>37&&speed>18,reversing:false,braking:speedLimit===0&&speed>.75,maneuver:0,
  });
}

export function hasSteering(input) {
  return Boolean(input.turn || input.tilt || input.roll || (!input.touchAssist && input.side) || input.lookX || input.lookY);
}

export function moveShip(ship, input, dt, objects) {
  if(dt<=0) return;
  const t=flightTuning;
  const { turn=0, tilt=0, roll=0, ahead=0, side=0, vertical=0, boost=false, brake=false, lookX=0, lookY=0, touchAssist=false,travelScale=1,directStrafe=false,heavyMouse=false }=input;
  ship.throttle=clamp(ahead,0,1);
  ship.reversing=ahead<-.05;
  ship.boosting=boost && ship.throttle>.05 && !brake;
  ship.braking=brake;
  const fwdAccel=t.thrust*(ship.boosting?t.boostAcceleration:1);
  const speedCap=ship.boosting?t.boost:Math.max(t.cruise,ship.speed/travelScale);
  // Unity accumulates velocity in ship-local axes, then applies passive or brake damping.
  const source=brake?[0,0,0]:[side*t.strafe,vertical*t.vertical,ahead*fwdAccel];
  let velocity=mul(cap(add(mul(ship.velocity,1/travelScale),mul(source,dt)),speedCap),Math.exp(-(brake?t.brake:t.drag)*dt));
  // Blend down to the cruise limit instead of abruptly killing the boost tail.
  if(!ship.boosting&&length(velocity)>t.cruise) velocity=cap(velocity,t.cruise+(length(velocity)-t.cruise)*Math.exp(-1.3*dt));
  // Centering the left stick damps only sideways drift in the touch profile.
  if(touchAssist && !side && !brake)velocity[0]*=Math.exp(-2.2*dt);
  const axes=basis(ship);
  const world=add(add(mul(axes.right,velocity[0]),mul(axes.up,velocity[1])),mul(axes.forward,velocity[2]));
  const applied=moveAndSlide(ship.position,mul(world,dt*travelScale),objects,ship.collisionRadius);
  ship.position=applied.position;
  const corrected=mul(applied.travel,1/dt);
  ship.velocity=[dot(corrected,axes.right),dot(corrected,axes.up),dot(corrected,axes.forward)];
  ship.speed=length(ship.velocity);

  // Local pitch/yaw/roll inertia, with the original A/D yaw and bank response.
  const bankFromStrafe=touchAssist||directStrafe?0:side;
  if(!heavyMouse)ship.heavyTurn=undefined;
  const [chasePitch,chaseYaw]=heavyMouse
    ?advanceHeavyTurn(ship.heavyTurn??=makeHeavyTurn(),lookX,lookY,dt):[0,0];
  const angular=add(ship.angular,[tilt*t.pitch*4*dt+(heavyMouse?0:lookY*5),
    -(turn*t.yaw*4+bankFromStrafe*t.strafeYaw)*dt-(heavyMouse?0:lookX*5),
    (-roll*t.roll+bankFromStrafe*t.strafeBank)*dt*2.7]);
  ship.angular=mul(cap(angular,t.maxAngular),Math.exp(-t.angularDrag*dt));
  ship.maneuver=clamp(Math.max(Math.abs(side),Math.abs(vertical),Math.abs(roll),
    (length(ship.angular)+Math.hypot(chasePitch,chaseYaw)/dt)/t.maxAngular),0,1);
  const [p,y,r]=[ship.angular[0]*dt+chasePitch,ship.angular[1]*dt+chaseYaw,ship.angular[2]*dt];
  ship.orientation=normal(quaternion(ship.orientation,quaternion(quaternion(axisAngle(1,y),axisAngle(0,p)),axisAngle(2,r))));
}

function moveAndSlide(start, displacement, bodies, craftRadius=COLLISION_RADIUS) {
  if(length(displacement)<1e-8) return { position:start,travel:zero() };
  let position=start.slice(), remaining=displacement, travel=zero();
  // Check a swept sphere, not only the endpoint; boost must not tunnel through planets.
  for (const body of bodies) {
    const delta=sub(position,body.position), d=length(delta), radius=body.radius+craftRadius+COLLISION_SKIN;
    if(d<radius) position=add(position,mul(d>1e-7?normal(delta):[0,1,0],radius-d));
  }
  for(let pass=0;pass<2;pass++){
    const range=length(remaining);
    if(range<1e-7) break;
    const direction=normal(remaining);
    let hit=null;
    for(const body of bodies){
      const offset=sub(position,body.position), radial=dot(offset,direction), radius=body.radius+craftRadius;
      const d=radial*radial-dot(offset,offset)+radius*radius;
      if(radial>=0||d<0) continue;
      const hitDistance=-radial-Math.sqrt(d);
      if(hitDistance>=0 && hitDistance<=range+COLLISION_SKIN && (!hit||hitDistance<hit.distance)) hit={distance:hitDistance,body};
    }
    const distance=hit?clamp(hit.distance-COLLISION_SKIN,0,range):range;
    const step=mul(direction,distance);
    position=add(position,step);travel=add(travel,step);
    if(!hit) break;
    const n=normal(sub(position,hit.body.position));
    remaining=mul(sub(direction,mul(n,dot(direction,n))),(range-distance)*.35);
  }
  return { position,travel };
}

export const scanRange=24;
export function scanner(ship, target, held, dt, elapsed) {
  const vector=sub(target.position,ship.position);
  const distance=length(vector);
  const surface=Math.max(0,distance-target.radius);
  const alignment=dot(forward(ship),vector)/Math.max(distance,1e-4);
  const status=surface>(target.scanRange??scanRange)?"far":alignment<.94?"aim":"ready";
  // An atlas waypoint has no dossier duration and never accumulates a scan.
  const seconds=Number.isFinite(target.seconds)&&target.seconds>0?target.seconds:null;
  const time=seconds&&held&&status==="ready"?Math.min(seconds,elapsed+dt):0;
  return {status,surface,time,ratio:seconds?time/seconds:0,complete:seconds!==null&&time===seconds};
}
