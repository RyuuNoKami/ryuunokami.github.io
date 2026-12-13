import { clamp, flightTuning } from "../flight/simulation.js";

// Original sound design; level follows the independent effects preference.
export function createAudio(session,page=document,{engine=true}={}) {
  let context,bus,core,edge,air,filter,previousBoost=false,lastMaster;
  function initialize(){
    context=session.context;
    const limiter=context.createDynamicsCompressor();
    limiter.threshold.value=-16;limiter.ratio.value=5;
    bus=context.createGain();bus.gain.value=0;
    bus.connect(limiter).connect(context.destination);
    if(!engine)return;
    const voice=(type,freq)=>{
      const osc=context.createOscillator(),level=context.createGain();
      osc.type=type;osc.frequency.value=freq;level.gain.value=0;
      osc.connect(level).connect(bus);osc.start();
      return {osc,level};
    };
    core=voice("sine",46);
    edge=voice("triangle",92);
    const buffer=context.createBuffer(1,2*context.sampleRate,context.sampleRate);
    const data=buffer.getChannelData(0);
    let x=.05;
    for(let i=0;i<data.length;i++){x=.93*x+.07*(Math.random()*2-1);data[i]=x*Math.min(1,i/320,(data.length-1-i)/320);}
    const noise=context.createBufferSource();
    noise.buffer=buffer;noise.loop=true;
    filter=context.createBiquadFilter();filter.type="bandpass";filter.frequency.value=170;filter.Q.value=.75;
    air=context.createGain();air.gain.value=0;
    noise.connect(filter).connect(air).connect(bus);noise.start();
  }
  function applyMaster(){
    if(!bus) return;
    const level=session.enabled("effects")&&!page.hidden ? .48 : 0;
    if(level!==lastMaster)bus.gain.setTargetAtTime(level,context.currentTime,.065);
    lastMaster=level;
  }
  page.addEventListener("visibilitychange",applyMaster);
  function transient(freq,end,delay,duration,level,type="sine"){
    const now=context.currentTime+delay;
    const osc=context.createOscillator(),env=context.createGain();
    osc.type=type;osc.frequency.setValueAtTime(freq,now);
    osc.frequency.exponentialRampToValueAtTime(end,now+duration);
    env.gain.setValueAtTime(.0001,now);
    env.gain.exponentialRampToValueAtTime(level,now+.03);
    env.gain.exponentialRampToValueAtTime(.0001,now+duration);
    osc.connect(env).connect(bus);
    osc.start(now);osc.stop(now+duration+.01);
    osc.onended=()=>{osc.disconnect();env.disconnect();};
  }
  return { update(ship,paused=false){
    const active=session.enabled("effects") && !page.hidden && session.context?.state==="running";
    if(active && !bus)initialize();
    applyMaster();
    if(!active||!engine) {previousBoost=false;return;}
    const now=context.currentTime;
    const boost=ship.boosting&&!paused;
    const speed=clamp(ship.speed/flightTuning.boost,0,1);
    const load=paused?0:Math.min(1,.17*ship.maneuver+.66*ship.throttle+.33*speed+.30*Number(boost)+.19*Number(ship.reversing));
    const rumble=paused ? .009 : .029+.10*load;
    core.osc.frequency.setTargetAtTime(46+27*load+22*speed,now,.14);
    edge.osc.frequency.setTargetAtTime(93+54*load+45*speed,now,.16);
    core.level.gain.setTargetAtTime(rumble,now,.15);
    edge.level.gain.setTargetAtTime(.01+.031*load,now,.19);
    air.gain.setTargetAtTime(load*.30,now,.16);
    filter.frequency.setTargetAtTime(135+380*load+480*speed,now,.16);
    if(boost&&!previousBoost) transient(47,105,0,.52,.11,"triangle");
    previousBoost=boost;
  }, notifyScan(){
    if(!session.enabled("effects")||session.context?.state!=="running"||page.hidden) return;
    if(!bus)initialize();
    applyMaster();
    transient(392,400,0,.23,.10);
    transient(587,609,.09,.32,.073);
  } };
}
