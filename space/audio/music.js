import { clamp, flightTuning } from "../flight/simulation.js";

const beat=60/82;
const bar=4*beat;
const hz=midi=>440 * 2**((midi-69)/12);
const floor=.0001;

// "Orbita quieta": a sixteen-bar original score. Melodic rests leave space for the cockpit.
const harmony=[
  [38,53,57,60,64], [34,53,57,60,65], [41,53,55,57,64], [36,52,55,62,69],
  [38,53,57,60,67], [34,53,57,62,65], [43,53,57,58,62], [36,52,57,62,67],
];
const phrases=[
  [[.5,76],[1.75,74],[3,69]], [[1,72],[2.5,77]], [[0,76],[2.25,79]], [[1.5,74],[3,72]],
  [[.5,81],[1.75,79],[3,76]], [[1,74],[2.5,77]], [[.75,74],[2.25,70]], [[1.5,69],[3,72]],
];

export function scoreBar(index) {
  const part=Math.floor(index/2)%harmony.length;
  const [bass,...notes]=harmony[part];
  const events=[];
  const add=(voice,note,start,length,level,pan)=>events.push({voice,note,start,length,level,pan});
  // Stagger the chord voices and let their tails overlap the next bar.
  if(index%2===0) {
    add("bass",bass,0,7.8,.18,0);
    notes.forEach((note,i)=>add("pad",note,i*.095,8.35-(i*.11),.073,[-.5,.4,-.23,.56][i]));
  }
  if(index%2===1) phrases[part].forEach(([offset,note],i)=>add("lead",note,offset,.72+.16*i,.1,i%2===0?-.2:.22));
  for(const [i,offset] of [.5,1.5,2.25,3.5].entries()) {
    add("pulse",i===0?bass+12:notes[(i+part)%notes.length]+12,offset,i===0?.46:.34,i===0?.21:.12,i%2===0?-.3:.3);
  }
  return events;
}

export function musicMix(ship,{enabled,hidden,ducked}) {
  const motion=clamp((ship.speed-2)/(flightTuning.cruise-2),0,1);
  const energy=clamp(Math.max(motion*.72,ship.throttle*.46)+Number(ship.boosting)*.4,0,1);
  return {master:enabled&&!hidden?(ducked ? .125 : .52):0,rhythm:.02+.75*energy**1.5};
}

export function createMusic(session,page=document) {
  let context,bus,pulse,echo,next=0,index=0,lastMix=-Infinity,lastMaster,lastPulse;
  let ship={speed:0,throttle:0,boosting:false},ducked=false;
  function initialize(){
    context=session.context;
    bus=context.createGain();bus.gain.value=0;
    pulse=context.createGain();pulse.gain.value=0;
    const polish=context.createBiquadFilter();polish.type="lowpass";polish.frequency.value=3100;polish.Q.value=.4;
    pulse.connect(bus);
    bus.connect(polish).connect(context.destination);
    echo=context.createDelay(1);
    echo.delayTime.value=.75*beat;
    const repeats=context.createGain();repeats.gain.value=.24;
    echo.connect(repeats).connect(echo);
    repeats.connect(bus);
  }
  function applyMix(force=false){
    if(!bus) return;
    const now=context.currentTime;
    if(!force && now-lastMix<.05) return;
    lastMix=now;
    const values=musicMix(ship,{enabled:session.enabled("music"),hidden:page.hidden,ducked});
    if(values.master!==lastMaster) {
      bus.gain.setTargetAtTime(values.master,now,values.master<lastMaster ? .075 : .28);
      lastMaster=values.master;
    }
    if(values.rhythm!==lastPulse) {
      pulse.gain.setTargetAtTime(values.rhythm,now,.45);
      lastPulse=values.rhythm;
    }
  }
  function play(event,start) {
    const {voice,note,length,level,pan}=event;
    const duration=length*beat;
    const swell=voice==="pad"||voice==="bass";
    const env=context.createGain();
    env.gain.setValueAtTime(floor,start);
    env.gain.exponentialRampToValueAtTime(level,start+(swell ? .95 : .025));
    if(swell)env.gain.exponentialRampToValueAtTime(level*.72,start+duration*.80);
    else if(voice==="pulse")env.gain.exponentialRampToValueAtTime(level*.42,start+duration*.65);
    else env.gain.exponentialRampToValueAtTime(level*.32,start+duration*.48);
    env.gain.exponentialRampToValueAtTime(floor,start+duration+(swell?1.1:.11));
    const spatial=context.createStereoPanner?.();
    const out=voice==="pulse"?pulse:bus;
    if(spatial){spatial.pan.value=pan;env.connect(spatial).connect(out);}
    else env.connect(out);
    if(voice==="lead") (spatial||env).connect(echo);
    // Warm voices use sine + a quiet, detuned triangle instead of sharp sawtooths.
    const layers=voice==="pad"||voice==="lead"?[["sine",1,0],["triangle",.25,voice==="pad"?-6:5]]:[[voice==="pulse"?"triangle":"sine",1,0]];
    let active=layers.length;
    for(const [wave,volume,detune] of layers){
      const oscillator=context.createOscillator(),levelNode=context.createGain();
      oscillator.type=wave;oscillator.frequency.value=hz(note);oscillator.detune.value=detune;
      levelNode.gain.value=volume;
      oscillator.connect(levelNode).connect(env);
      oscillator.onended=()=>{
        oscillator.disconnect();levelNode.disconnect();
        if(--active===0){env.disconnect();spatial?.disconnect();}
      };
      oscillator.start(start);
      oscillator.stop(start+duration+(swell?1.14:.15));
    }
  }
  page.addEventListener("visibilitychange",()=>applyMix(true));
  return {update(nextShip,quiet=false){
    ship=nextShip;
    const changed=quiet!==ducked;
    ducked=quiet;
    const active=session.enabled("music")&&!page.hidden&&session.context?.state==="running";
    if(active&&!bus)initialize();
    applyMix(changed);
    if(!active)return;
    const now=context.currentTime;
    // Keep the queued phrase when quickly toggled; don't replay notes missed in background.
    if(next<now) {
      if(next>0 && index%2===1) index++;
      next=now+.06;
    }
    while(next<now+.18) {
      for(const event of scoreBar(index))play(event,next+event.start*beat);
      index=(index+1)%16;
      next+=bar;
    }
  }};
}
