import { clamp } from "../flight/simulation.js";

const smooth=(parameter,value,now,seconds)=>parameter.setTargetAtTime(value,now,seconds);
const drives={
 seat:{cut:690,body:1,texture:.83,air:.56,fx:.88,pan:0},
 bridge:{cut:285,body:1.04,texture:.54,air:.27,fx:.60,pan:0},
 outside:{cut:1560,body:.68,texture:.90,air:1,fx:1,pan:0},
};

export function defenderEngineMix(ship,{perspective="seat",walkX=0,walkZ=0,paused=false}={}){
 const view=drives[perspective]||drives.seat;
 const speed=clamp((ship.speed||0)/90,0,1),throttle=clamp(ship.throttle||0,0,1);
 const boost=!paused&&Boolean(ship.boosting)&&!ship.braking;
 const brake=!paused&&Boolean(ship.braking);
 const load=paused?0:brake?.09:clamp(.65*throttle+.33*speed+.37*Number(boost)+.15*Number(Boolean(ship.reversing)),0,1);
 const bridge=perspective==="bridge";
 const distance=bridge?Math.min(1,Math.hypot(walkX,walkZ)/5):0;
 const pan=bridge?clamp(-walkX*.062,-.25,.25):view.pan;
 return {
  perspective,boost,brake,load,pan,
  cutoff:view.cut*(1+load*.79)*(1-.19*distance),
  body:(.066+.085*load)*view.body*(1-.12*distance)*(paused?.29:1),
  harmonic:(.016+.049*load)*view.texture*(paused?.20:1),
  grain:(.015+.092*load)*view.air*(paused?.10:1),
  pulse:(bridge?.015:.009)*(1+load*.50)*(paused?.4:1),
  pitch:39+24*load+9*speed+Number(boost)*10,
  fx:view.fx,
 };
}

function noiseLoop(context){
 const n=Math.floor(context.sampleRate*3),extra=Math.floor(context.sampleRate*.10),source=new Float32Array(n+extra);
 let seed=12768,low=0,last=0;
 for(let i=0;i<source.length;i++){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const white=seed/2147483648-1;
  low=.955*low+.045*white;
  last=.54*last+.46*white;
  source[i]=.76*low+.24*last;
 }
 const clip=context.createBuffer(1,n,context.sampleRate),target=clip.getChannelData(0);
 target.set(source.subarray(0,n));
 for(let i=0;i<extra;i++){
  const t=(i+1)/extra;
  const mix=.5-.5*Math.cos(t*Math.PI);
  target[i]=source[n+i]*(1-mix)+source[i]*mix;
 }
 return clip;
}

export function createDefenderEngineRig(context,destination=context.destination){
 const limiter=context.createDynamicsCompressor();
 limiter.threshold.value=-17;limiter.knee.value=12;limiter.ratio.value=5;
 limiter.attack.value=.013;limiter.release.value=.24;
 const master=context.createGain();master.gain.value=0;
 master.connect(limiter).connect(destination);
 const lowpass=context.createBiquadFilter();lowpass.type="lowpass";lowpass.frequency.value=690;lowpass.Q.value=.4;
 const pan=context.createStereoPanner();
 lowpass.connect(pan).connect(master);
 const floor=context.createBiquadFilter();floor.type="lowpass";floor.frequency.value=114;floor.Q.value=.65;
 floor.connect(lowpass);
 const bodyGain=context.createGain();bodyGain.gain.value=0;bodyGain.connect(floor);
 function voice(type,hz,output){
  const tone=context.createOscillator(),gain=context.createGain();
  tone.type=type;tone.frequency.value=hz;gain.gain.value=0;
  tone.connect(gain).connect(output);tone.start();return {tone,gain};
 }
 const reactor=voice("sine",39,bodyGain),mechanical=voice("triangle",84,lowpass);
 const pulse=voice("sine",5.5,bodyGain.gain);reactor.gain.gain.value=1;
 const buffer=noiseLoop(context),wash=context.createBufferSource(),washGain=context.createGain();
 wash.buffer=buffer;wash.loop=true;washGain.gain.value=0;
 const flow=context.createBiquadFilter();flow.type="bandpass";flow.frequency.value=290;flow.Q.value=.78;
 wash.connect(flow).connect(washGain).connect(lowpass);wash.start();
 function transient(kind,mix,now=context.currentTime){
  const isBoost=kind==="boost",tone=context.createOscillator(),env=context.createGain(),duration=isBoost?.68:.43;
  tone.type=isBoost?"triangle":"sine";
  tone.frequency.setValueAtTime(isBoost?43:125,now);
  tone.frequency.exponentialRampToValueAtTime(isBoost?112:40,now+duration*.88);
  env.gain.setValueAtTime(.0001,now);
  env.gain.exponentialRampToValueAtTime((isBoost?.092:.080)*mix.fx,now+(isBoost?.082:.045));
  env.gain.exponentialRampToValueAtTime(.0001,now+duration);
  tone.connect(env).connect(lowpass);
  tone.start(now);tone.stop(now+duration+.01);
  tone.onended=()=>{tone.disconnect();env.disconnect();};
  const vent=context.createBufferSource(),band=context.createBiquadFilter(),level=context.createGain();
  vent.buffer=buffer;band.type="bandpass";band.Q.value=.68;
  band.frequency.setValueAtTime(isBoost?190:570,now);
  band.frequency.exponentialRampToValueAtTime(isBoost?780:195,now+duration);
  level.gain.setValueAtTime(.0001,now);
  level.gain.exponentialRampToValueAtTime((isBoost?.23:.26)*mix.fx,now+.06);
  level.gain.exponentialRampToValueAtTime(.0001,now+duration);
  vent.connect(band).connect(level).connect(lowpass);vent.start(now,.28);vent.stop(now+duration+.012);
  vent.onended=()=>{vent.disconnect();band.disconnect();level.disconnect();};
 }
 return {
  level(value,now=context.currentTime){smooth(master.gain,value,now,.08);},
  apply(mix,now=context.currentTime){
   smooth(lowpass.frequency,mix.cutoff,now,.19);
   smooth(pan.pan,mix.pan,now,.24);
   smooth(reactor.tone.frequency,mix.pitch,now,.12);
   smooth(mechanical.tone.frequency,mix.pitch*2.15,now,.15);
   smooth(bodyGain.gain,mix.body,now,.15);
   smooth(mechanical.gain.gain,mix.harmonic,now,.18);
   smooth(pulse.tone.frequency,5.25+3.1*mix.load,now,.27);
   smooth(pulse.gain.gain,mix.pulse,now,.19);
   smooth(flow.frequency,210+550*mix.load,now,.17);
   smooth(washGain.gain,mix.grain,now,.17);
  },transient
 };
}

export function createDefenderEngine(session,page=document){
 let rig,prevBoost=false,prevBrake=false,enabled=false,last=null;
 const visibility=()=>{
  if(page.hidden&&rig){rig.level(0);enabled=false;prevBoost=prevBrake=false;}
 };
 page.addEventListener("visibilitychange",visibility);
 return {
  update(ship,view){
   const active=session.enabled("effects")&&!page.hidden&&session.context?.state==="running";
   if(active&&!rig)rig=createDefenderEngineRig(session.context);
   if(active!==enabled){rig?.level(active?.54:0);enabled=active;}
   if(!active){prevBoost=prevBrake=false;return;}
   const mix=defenderEngineMix(ship,view);
   rig.apply(mix);
   if(mix.boost&&!prevBoost)rig.transient("boost",mix);
   if(mix.brake&&!prevBrake)rig.transient("brake",mix);
   prevBoost=mix.boost;prevBrake=mix.brake;last=mix;
  },
  state(){return {active:enabled,mix:last};}
 };
}
