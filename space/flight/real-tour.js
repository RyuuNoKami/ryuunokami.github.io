import { approach,buildLeg,realCenter } from "./physical-flight.js";
import { aimAt,basis,resetMotion } from "./simulation.js";

const add=(a,b)=>a.map((x,i)=>x+b[i]), sub=(a,b)=>a.map((x,i)=>x-b[i]), mul=(a,n)=>a.map(x=>x*n);
const magnitude=a=>Math.hypot(...a), dist=(a,b)=>magnitude(sub(a,b));
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const ratio=x=>Math.max(0,Math.min(1,x));
const unit=a=>mul(a,1/(magnitude(a)||1));
const smooth=x=>{const t=ratio(x);return t*t*(3-2*t);};
const TURN_RATE=.85, BOOST=2.6, BRAKE_STRENGTH=.29, BRAKE_LEAD=.58;
const STILL=1e-8, OBSERVATION=.001, ARRIVAL_MARGIN=.01;
const cross=([x,y,z],[X,Y,Z])=>[y*Z-z*Y,z*X-x*Z,x*Y-y*X];

// Align vectors directly. Converting a unit vector into a world point loses
// precision at planetary distances; undoing that conversion can send a ship
// kilometers off course. A shortest swing also avoids yaw/roll discontinuities
// at the poles; an exact about-face consistently turns around local up.
function turnNose(ship,desired,dt,rate=TURN_RATE){
 const frame=basis(ship),normal=cross(frame.forward,desired);
 const sine=magnitude(normal),cosine=dot(frame.forward,desired);
 const angle=Math.atan2(sine,cosine);
 if(angle<1e-14)return true;
 const travel=Math.min(angle,dt*rate),half=travel*.5;
 const [x,y,z]=ship.orientation, w=ship.orientation[3];
 const [X,Y,Z]=mul(sine>1e-13?mul(normal,1/sine):frame.up,Math.sin(half));
 const W=Math.cos(half);
 const q=[W*x+X*w+Y*z-Z*y,W*y-X*z+Y*w+Z*x,W*z+X*y-Y*x+Z*w,W*w-X*x-Y*y-Z*z];
 ship.orientation=mul(q,1/magnitude(q));
 ship.angular=[0,0,0];ship.heavyTurn=undefined;
 return angle<=dt*rate;
}
function clearance(a,b,c){
 const d=sub(b,a), delta=sub(c,a);
 return magnitude(sub(delta,mul(d,ratio(dot(delta,d)/(dot(d,d)||1)))));
}
function sight(a,b,bodies){
 return bodies.every(body=>{
  const margin=body.name==="Saturno"?2.45:body.name==="Urano"?2.08:body.name==="Nettuno"?2.63:1.08;
  const radius=Math.min(body.radius*margin,dist(a,body.position)*.999,dist(b,body.position)*.999);
  return clearance(a,b,body.position)>Math.max(body.radius,radius);
 });
}

// Path points are navigation aids, not positions assigned to the ship. Skip
// every unnecessary bend while keeping a swept corridor around solid bodies.
function guide(planned,bodies){
 const nodes=planned.nodes, out=[nodes[0]];
 for(let i=0;i<nodes.length-1;){
  let j=nodes.length-1;
  while(j>i&&!sight(nodes[i],nodes[j],bodies))j--;
  if(j===i)throw new Error("Nessuna traiettoria libera");
  out.push(nodes[j]);i=j;
 }
 return out;
}
function worldVelocity(ship){
 const a=basis(ship);
 return [a.right,a.up,a.forward].reduce((v,e,i)=>add(v,mul(e,ship.velocity[i])),[0,0,0]);
}
function telemetry(ship,velocity,throttle,braking,boosting){
 const a=basis(ship);
 Object.assign(ship,{velocity:[dot(velocity,a.right),dot(velocity,a.up),dot(velocity,a.forward)],speed:magnitude(velocity),
  throttle,boosting,braking,reversing:false,maneuver:0});
}

export function makeRealWorld(world){
 const bodies=world.bodies.map(body=>({...body,position:realCenter(body),
  radius:body.radiusKm??(body.group==="Sonda"?.008:body.group==="Cometa"?5:10),
  illustrative:!body.radiusKm,
  scanRange:Math.max(.4,(body.radiusKm??.01)*5.5)}));
 const byId=new Map(bodies.map(b=>[b.id,b])),byName=new Map(bodies.map(b=>[b.name,b]));
 return {...world,bodies,byId,byName,real:true,spawn:approach(byId.get("earth")),
  solid:bodies.filter(b=>!b.illustrative),
  setTime(seconds){
   world.setTime?.(seconds);
   this.ephemerisTime=seconds;
   for(const body of bodies){
    const upstream=world.byId.get(body.id);
    if(!upstream.dynamic)continue;
    body.axes=upstream.axes;body.positionKm=upstream.positionKm;body.ephemerisAvailable=upstream.ephemerisAvailable;
    const center=realCenter(body);
    for(let i=0;i<3;i++)body.position[i]=center[i];
   }
  },
  update(day){for(const b of bodies)if(!b.dynamic)b.rotation=day*.17/(1+(b.radiusKm??1)/9500);}};
}

export function manualScale(ship,world){
 const clearance=Math.min(...world.solid.map(b=>Math.max(0,dist(ship.position,b.position)-b.radius)));
 return Math.max(.025,Math.min(100000,clearance/320));
}

export function createRealTour(world){
 let active=true,targetName=null,leg=null,jump=-1,blocked=false,velocity=null,turnTime=0,observe=0;
 let progress=0,segment=0, phase="align", work=0, accel=0, past=0, nominal=0, pending=null;
 let burn=0,brakeStart=0,lastAccel=[0,0,0],course=null,retro=null,targetFrame=null;
 const reset=()=>{
  targetName=null;leg=null;jump=-1;blocked=false;velocity=null;turnTime=observe=0;
  segment=0;phase="align";work=accel=past=nominal=progress=burn=brakeStart=0;pending=course=retro=targetFrame=null;lastAccel=[0,0,0];
 };
 const configure=(ship)=>{
  progress=0;
  const offset=sub(leg.nodes[segment+1],ship.position);
  work=magnitude(offset);course=unit(offset);retro=null;
  nominal=Math.min(23,Math.max(5,Math.log1p(work/2200)*1.8));
  accel=work/(nominal*nominal*.12);
  phase="align";turnTime=0;burn=brakeStart=0;
 };
 const plan=(ship,target)=>{
  leg=null;observe=0;pending=null;segment=0;past=0;phase="align";blocked=false;
  const destination=world.byName.get(target.label);
  if(!destination||destination.ephemerisAvailable===false){blocked=true;return;}
  if(dist(ship.position,approach(destination))<ARRIVAL_MARGIN){phase="observe";return;}
  try {
   const end=approach(destination);
   const nodes=sight(ship.position,end,world.solid)?[ship.position,end]:
    guide(buildLeg(ship.position,destination,world.solid,{leaveInnerMargin:true}),world.solid);
   leg={nodes,lengthKm:nodes.slice(1).reduce((sum,p,i)=>sum+dist(nodes[i],p),0)};
   configure(ship);
  }catch{blocked=true;}
 };
 // When the pilot already has usable momentum along the new route, keep it.
 // Off-axis or unsafe handoffs shed drift with independent braking thrusters.
 const continueAlongDrift=(ship,target,speed)=>{
  const destination=world.byName.get(target.label);
  if(!destination||destination.ephemerisAvailable===false)return false;
  const start=ship.position,end=approach(destination),drift=unit(velocity),offset=sub(end,start);
  const along=dot(offset,drift);
  if(along<ARRIVAL_MARGIN||magnitude(sub(offset,mul(drift,along)))>=OBSERVATION*.5)return false;
  const projected=add(start,mul(drift,along));
  if(!sight(start,projected,world.solid)||!sight(start,end,world.solid))return false;
  const cruiseTime=Math.min(23,Math.max(5,Math.log1p(along/2200)*1.8));
  const braking=BRAKE_STRENGTH*along/(cruiseTime*cruiseTime*.12);
  const forward=basis(ship).forward;
  const angular=Math.atan2(magnitude(cross(forward,drift)),dot(forward,drift));
  if(speed*(BRAKE_LEAD+angular/TURN_RATE+.45)+speed*speed/(2*braking)>=along)return false;
  leg={nodes:[start,end],lengthKm:along};
  pending=null;observe=0;segment=0;past=0;blocked=false;
  configure(ship);
  course=drift;
  if(angular<1e-12)phase="thrust";
  return true;
 };
 const integrate=(ship,dt,acceleration)=>{
  lastAccel=acceleration;
  if(magnitude(acceleration)===0&&magnitude(velocity)<=STILL)return;
  const nextVelocity=add(velocity,mul(lastAccel,dt));
  const position=add(ship.position,mul(add(velocity,nextVelocity),dt*.5));
  // Discrete sweep is only a fail-safe; advance planning provides clearance.
  if(!world.solid.every(body=>clearance(ship.position,position,body.position)>body.radius)){
   blocked=true;leg=null;pending=null;velocity=[0,0,0];telemetry(ship,velocity,0,false,false);return;
  }
  ship.position=position;velocity=nextVelocity;
 };
 return {
  get active(){return active;},
  setActive(value){if(value!==active){active=value;reset();}},
  get jumping(){return jump>=0;},
  get canJump(){return Boolean(active&&leg&&jump<0&&leg.lengthKm>=5000);},
  startJump(){if(!this.canJump)return false;jump=0;return true;},
  details(){return {jump,progress:leg?ratio((past+progress)/leg.lengthKm):blocked?0:1,traveling:Boolean(leg)||Boolean(pending),blocked,
   cruiseSpeed:nominal>0?work/nominal*1.05:0,eta:leg?nominal*Math.max(0,1-(past+progress)/leg.lengthKm):0,route:leg?.nodes??[],exit:leg?.nodes.at(-1),phase,inertial:true,worldVelocity:velocity?.slice()??[0,0,0],worldAcceleration:lastAccel.slice()};},
  update(ship,target,_,dt,boost=false){
   if(!active||!target||dt<=0)return false;
   lastAccel=[0,0,0];
   if(!velocity)velocity=worldVelocity(ship);
   // Use a translating arrival frame for moving destinations. Apply the
   // same displacement to the swept corridor, so braking still integrates
   // physical motion relative to the moving aim point. No endpoint snap.
   const destination=world.byName.get(target.label);
   if(destination?.ephemerisAvailable===false){
    blocked=true;leg=null;pending=null;jump=-1;telemetry(ship,velocity,0,false,false);return false;
   }
   if(destination?.dynamic&&target.label===targetName&&targetFrame&&!pending&&!blocked){
    const drift=sub(approach(destination),targetFrame);
    ship.position=add(ship.position,drift);
    if(leg)leg.nodes=leg.nodes.map(point=>add(point,drift));
   }
   targetFrame=destination?.dynamic?approach(destination):null;
   if(target.label!==targetName&&jump<0){
    targetName=target.label;
    const speed=magnitude(velocity);
    if(speed<=STILL)plan(ship,target);
    else if(!continueAlongDrift(ship,target,speed)){
     // A manual handoff has drift, but no previous leg acceleration budget.
     if(!accel)accel=magnitude(velocity)/(1.5*BRAKE_STRENGTH);
     pending=target;phase="retarget";retro=mul(unit(velocity),-1);observe=0;turnTime=0;
    }
   }
   if(jump>=0){
    telemetry(ship,velocity,0,false,false);
    jump+=dt/2.5;
    if(jump>=.73&&leg){ship.position=leg.nodes.at(-1).slice();leg=null;pending=null;velocity=[0,0,0];resetMotion(ship);aimAt(ship,target.position);}
    if(jump<1)return false;
    jump=-1;
   }
   if(blocked)return false;
   if(!leg&&!pending){
    const settled=turnNose(ship,unit(sub(target.position,ship.position)),dt);
    telemetry(ship,velocity,0,false,false);
    observe=settled?observe+dt:0;
    return observe>=1.55;
   }
   // Fixed-size substeps preserve the stopping distance and handle uneven FPS.
   for(let left=dt;left>1e-9&&(leg||pending)&&!blocked;){
    const step=Math.min(left,1/60);
    left-=step;
    const goal=leg?.nodes[segment+1], speed=magnitude(velocity);
    const delta=goal?sub(goal,ship.position):[0,0,0], remaining=magnitude(delta);
    let thrust=0, appliedBoost=false, duration=step, stopped=false;
    const mainAccel=Math.max(accel,1e-5), brakingAccel=mainAccel*BRAKE_STRENGTH, throttleMax=mainAccel*(boost?BOOST:1);
    const stopDistance=speed*BRAKE_LEAD+speed*speed/(2*brakingAccel);
    if(phase==="align"){
     turnTime+=step;
     if(turnNose(ship,course,step,TURN_RATE*(1-Math.exp(-turnTime*3))))phase="thrust";
    } else if(phase==="thrust"||phase==="coast"){
     if(speed>STILL&&stopDistance>=remaining){
      phase="brake";retro=mul(unit(velocity),-1);brakeStart=speed;
     }else{
      const room=Math.max(0,remaining-stopDistance);
      const cap=work/nominal*(boost?2.35:1.05);
      thrust=Math.min(throttleMax,Math.max(0,(cap-speed)/step),room/(step*(BRAKE_LEAD+speed/brakingAccel+step*2)));
      appliedBoost=boost&&thrust>mainAccel;
      phase=thrust>0?"thrust":"coast";
     }
    }
    const braking=phase==="brake"||phase==="retarget";
    let force=mul(basis(ship).forward,thrust);
    if(braking&&speed>STILL){
     // Independent braking thrusters oppose inertial velocity without
     // pointing the main engines at the destination.
     const closing=Math.max(0,-dot(velocity,retro));
     if(phase==="brake"){
      const along=-dot(delta,retro);
      if(!burn)burn=Math.min(brakingAccel,closing*closing/(2*Math.max(along,1e-12)));
      if(segment===leg.nodes.length-2){
       // Keep pointing along the leg until the terminal approach, then
       // ease straight toward the body in the same stop, not a second turn.
       const t=smooth((1-speed/Math.max(brakeStart,STILL)-.78)/.22);
       const bodyBearing=unit(sub(target.position,ship.position));
       turnNose(ship,bodyBearing,step,TURN_RATE*t);
      }
     }
     const counter=phase==="retarget"?brakingAccel:burn;
     force=mul(retro,counter);
     stopped=closing<=counter*step;
     if(stopped)duration=counter>0?closing/counter:0;
    }
    integrate(ship,duration,force);
    if(stopped&&!blocked)velocity=[0,0,0];
    if(blocked)break;
    if(goal)progress=Math.max(progress,work-dist(ship.position,goal));
    telemetry(ship,velocity,braking?0:ratio(thrust/mainAccel),braking,appliedBoost);
    if(magnitude(velocity)<=STILL&&(phase==="retarget"||phase==="brake")){
     if(pending){plan(ship,pending);continue;}
     // Up to 10 m of accumulated integration error at interplanetary scale
     // is an observation tolerance, not another all-the-way-around maneuver.
     const tolerance=Math.max(OBSERVATION,Math.min(ARRIVAL_MARGIN,work*1e-10));
     if(dist(ship.position,goal)>=tolerance){configure(ship);continue;}
     past+=work;segment++;
     if(segment===leg.nodes.length-1){leg=null;phase="observe";}
     else configure(ship);
    }
   }
   return false;
  }
 };
}
