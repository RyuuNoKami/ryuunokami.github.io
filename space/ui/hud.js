import { clamp, flightTuning } from "../flight/simulation.js";

const arc = 105 * Math.PI / 180;
const tau = 2 * Math.PI;
const wrap = a => ((a + Math.PI) % tau + tau) % tau - Math.PI;
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const shift = angle => 50 + clamp(angle/arc,-1,1)*50;

// Same camera-plane signed bearing as Unity's ProfileCompassView.
export function compassBearing(pose, position) {
  const relative=position.map((x,i)=>x-pose.position[i]);
  const x=dot(relative,pose.right),z=dot(relative,pose.forward);
  return Math.hypot(x,z)<1e-6?0:Math.atan2(x,z);
}

// Direction in the pilot's screen plane, including pitch and roll.
export function steeringCue(pose, origin, position, visible=false) {
  const relative=position.map((value,i)=>value-origin[i]);
  if(Math.hypot(...relative)<1e-6) return null;
  const x=dot(relative,pose.right),y=dot(relative,pose.up),z=dot(relative,pose.forward);
  const fromCenter=Math.atan2(Math.hypot(x,y),z);
  // Hysteresis prevents flashing just outside the reticle.
  if(fromCenter<(visible?7:10)*Math.PI/180) return null;
  // Directly behind, either direction works; consistently suggest right.
  return Math.PI-fromCenter<3*Math.PI/180?90:Math.atan2(x,y)*180/Math.PI;
}

const labels = {
  it:{ compass:"Bussola di navigazione", travel:"In rotta", autoAim:"Allineamento automatico", free:"Esplorazione libera", find:"Punta un pianeta da scansionare", objective:"Segnale", speed:"Velocità", range:"Distanza", state:"Stato di volo", cruise:"Crociera",
    boost:"Boost", brake:"Frenata", reverse:"Retromarcia", scanning:"Scansione in corso", ready:"Segnale rilevato", far:"Fuori portata",
    aim:"Allinea il mirino", complete:"Dossier sbloccato", progress:"Avanzamento scansione", clear:"Tutti i segnali decifrati" },
  en:{ compass:"Navigation compass", travel:"En route", autoAim:"Auto-aligning", free:"Free exploration", find:"Aim at a planet to scan it", objective:"Signal", speed:"Velocity", range:"Range", state:"Flight mode", cruise:"Cruise",
    boost:"Boost", brake:"Braking", reverse:"Reverse", scanning:"Scanning", ready:"Signal detected", far:"Out of range",
    aim:"Align the reticle", complete:"Dossier unlocked", progress:"Scan progress", clear:"All signals decoded" },
};

function text(node,value){ if(node.textContent!==value) node.textContent=value; }
function make(layer,className,content){
  const node=document.createElement("span");
  node.className=className;
  if(content)node.textContent=content;
  layer.append(node);
  return node;
}

export function createHud(root,route,lang,{real=false}={}) {
  const get=id=>root.querySelector("#"+id), t=labels[lang];
  const fmt=new Intl.NumberFormat(lang,{notation:"compact",maximumFractionDigits:1});
  if(real)get("speedUnit").textContent="km/s";
  const nav=get("compass"), track=get("compassTrack"), selected=get("compassTarget"), distance=get("compassRange");
  const arrow=get("steeringCue");
  const reticle=get("reticle"), scan=get("scanHud"), scannerText=get("scanState"), scanTarget=get("scanTarget");
  const pct=get("scanPercent"), progress=get("progress"), speed=get("shipSpeed"), speedMode=get("speedMode"), velocity=get("velocityTape");
  const step=get("missionStep");
  const bearing=make(nav,"mobile-bearing"),compact=make(nav,"mobile-distance");
  bearing.setAttribute("aria-hidden","true");bearing.hidden=true;
  nav.insertBefore(bearing,selected);
  nav.setAttribute("aria-label",t.compass);
  text(get("speedLabel"),real?(lang==="it"?"Velocità apparente":"Apparent speed"):t.speed);
  velocity.setAttribute("aria-label",t.speed);
  progress.setAttribute("aria-label",t.progress);
  const bearingTicks=Array.from({length:36},(_,i)=>({
    angle:i*tau/36,node:make(track,"compass-tick"+(i%3===0?" major":""),i%3===0?String(i*10).padStart(3,"0"):""),
  }));
  const pin=make(track,"compass-pin selected");
  function choose(signal,completed,free=false) {
    pin.hidden=!signal;
    bearing.hidden=!signal;
    arrow.hidden=true;
    scan.hidden=true;
    text(selected,signal?.name??(free?t.free:t.clear));
    text(step,free?completed+"/"+route.length:signal?t.objective+" "+(completed+1)+"/"+route.length:route.length+"/"+route.length);
    nav.classList.toggle("route-complete",completed===route.length);
    if(!signal) {
      text(distance,"");text(compact,"");
      if(free) {
        text(scannerText,t.find);
        text(scanTarget,"");
        text(pct,"0%");
        progress.value=0;
        delete reticle.dataset.state;
        delete scan.dataset.state;
      }
    }
  }
  function setFlightAim(point){
    reticle.hidden=!point;
    if(!point)return;
    const x=(100*point[0]).toFixed(3)+"%",y=(100*point[1]).toFixed(3)+"%";
    if(reticle.style.left!==x)reticle.style.left=x;
    if(reticle.style.top!==y)reticle.style.top=y;
  }
  return { choose, setFlightAim, update(pose, ship, current, reading, guided=false) {
    if(pose){
      const heading=Math.atan2(pose.forward[0],-pose.forward[2]);
      for(const tick of bearingTicks){
        const angle=wrap(tick.angle-heading);
        tick.node.hidden=Math.abs(angle)>arc*.98;
        if(!tick.node.hidden)tick.node.style.left=shift(angle)+"%";
      }
      if(current){
        const angle=compassBearing(pose,current.position);
        const relative=current.position.map((v,i)=>v-pose.position[i]);
        const x=dot(relative,pose.right),y=dot(relative,pose.up);
        const pointer=dot(relative,pose.forward)<0&&Math.hypot(x,y)<Math.hypot(...relative)*.05
          ?180:Math.atan2(x,y)*180/Math.PI;
        bearing.style.setProperty("--target-angle",(Math.hypot(x,y)<1e-10?0:pointer).toFixed(0)+"deg");
        pin.style.left=clamp(shift(angle),3,97)+"%";
        text(pin,angle < -arc*.94?"❮":angle > arc*.94?"❯":"▼");
        const direction=!guided && reading && !reading.complete && reading.ratio===0
          ? steeringCue(pose,ship.position,current.position,!arrow.hidden)
          : null;
        arrow.hidden=direction===null;
        if(!arrow.hidden)arrow.style.setProperty("--steer-angle",direction.toFixed(2)+"deg");
      }
    }
    text(speed,real?fmt.format(ship.speed):String(Math.round(ship.speed)).padStart(3,"0"));
    text(speedMode,ship.braking?t.brake:ship.boosting?t.boost:ship.reversing?t.reverse:t.cruise);
    velocity.value=Math.min(1,(ship.motionSpeed??ship.speed)/(ship.boosting?flightTuning.boost:flightTuning.cruise));
    scan.hidden=!(current&&reading&&reading.status==="ready"&&(reading.ratio>0||reading.complete));
    if(!reading||!current) return;
    const range=reading.displayRange??(real?fmt.format(reading.surface)+" km":Math.round(reading.surface)+" u");
    text(distance,t.range+" "+range);text(compact,range);
    const state=reading.complete?"complete":reading.ratio>0?"scanning":reading.status;
    if(reticle.dataset.state!==state)reticle.dataset.state=state;
    if(scan.dataset.state!==state)scan.dataset.state=state;
    const percent=Math.round(reading.ratio*100);
    reticle.style.setProperty("--scan-fill",percent+"%");
    text(scannerText,guided&&state==="far"?t.travel:guided&&state==="aim"?t.autoAim:t[state]);
    text(scanTarget,current.name);
    text(pct,percent+"%");
    progress.value=reading.ratio;
  } };
}
