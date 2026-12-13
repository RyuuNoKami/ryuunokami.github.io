const profiles={
 Sole:{name:"Sole",label:"Pulsazioni solari",shape:"sine",base:57,seq:[1,1.08,.94],gap:.43,duration:1.55,noise:120,src:"https://www.nasa.gov/universe/sounds-of-the-sun/"},
 Terra:{name:"Terra",label:"Eco magnetosferica",shape:"sine",base:510,seq:[.80,1.17,1.43],gap:.18,duration:.64,noise:700,src:"https://www.nasa.gov/historical-sounds/"},
 Luna:{name:"Luna",label:"Rilevamento radar",shape:"sine",base:605,seq:[1,.62,1],gap:.32,duration:.43,noise:850},
 Marte:{name:"Marte",label:"Sonda atmosferica",shape:"triangle",base:182,seq:[.87,1.09,1],gap:.26,duration:.78,noise:500},
 Giove:{name:"Giove",label:"Tempesta magnetica",shape:"triangle",base:125,seq:[.8,1.45,.72,1.18],gap:.21,duration:1.2,noise:290,src:"https://science.nasa.gov/missions/cassini/nasas-cassini-listens-to-eerie-new-sounds-of-space-near-jupiter/"},
 Saturno:{name:"Saturno",label:"Emissione aurorale",shape:"sine",base:214,seq:[.62,1,1.47],gap:.31,duration:1.4,noise:390,src:"https://science.nasa.gov/photojournal/bizarre-sounds-of-saturns-radio-emissions/"},
 Encelado:{name:"Encelado",label:"Interazione con il plasma",shape:"sine",base:392,seq:[1.1,.94,.73],gap:.24,duration:.95,noise:950,src:"https://science.nasa.gov/resource/sound-of-saturn-radio-emissions-of-the-planet-and-enceladus/"},
 Titano:{name:"Titano",label:"Ritorno della sonda",shape:"sine",base:334,seq:[1,.85,1.12],gap:.25,duration:.82,noise:420},
 Urano:{name:"Urano",label:"Impulsi polari",shape:"sine",base:250,seq:[.70,1.21,.88],gap:.39,duration:.62,noise:410},
 Nettuno:{name:"Nettuno",label:"Banda profonda",shape:"sine",base:115,seq:[1,.71,1.11],gap:.37,duration:1.20,noise:210},
 Plutone:{name:"Plutone",label:"Echo in banda stretta",shape:"sine",base:518,seq:[1,.83],gap:.43,duration:.53,noise:470},
 "Voyager 1":{name:"Voyager 1",label:"Telemetria della sonda",shape:"sine",base:847,seq:[1,1,.76,1.22],gap:.115,duration:.22,noise:1050,src:"https://science.nasa.gov/science-research/planetary-science/01nov_ismsounds/"},
 "Europa Clipper":{name:"Europa Clipper",label:"Portante della sonda",shape:"sine",base:666,seq:[1,1.26,.89],gap:.16,duration:.30,noise:1150},
};
export const signalEntries=Object.values(profiles);
const fallback={name:"Sensori",label:"Eco strumentale",shape:"sine",base:386,seq:[.9,1.08],gap:.29,duration:.56,noise:610};
export const signalProfile=name=>profiles[name]||fallback;
function noiseBuffer(ctx){
 const b=ctx.createBuffer(1,Math.floor(ctx.sampleRate*2),ctx.sampleRate),d=b.getChannelData(0);let r=15,l=0;
 for(let i=0;i<d.length;i++){r=(Math.imul(r,1664525)+1013904223)>>>0;l=l*.90+(r/4294967296*2-1)*.1;d[i]=l;}
 return b;
}
export function renderSignal(ctx,destination,name,{when=ctx.currentTime,pan=0,level=.75}={}){
 const p=signalProfile(name),bus=ctx.createGain(),panner=ctx.createStereoPanner();
 const end=when+p.duration+(p.seq.length-1)*p.gap;
 panner.pan.value=Math.max(-.7,Math.min(.7,pan));bus.gain.value=level;
 bus.connect(panner).connect(destination);
 const noise=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),noiseGain=ctx.createGain();
 noise.buffer=noiseBuffer(ctx);filter.type="bandpass";filter.frequency.value=p.noise;filter.Q.value=1.15;
 const ramp=noiseGain.gain;ramp.setValueAtTime(0,when);ramp.linearRampToValueAtTime(.043,when+.27);ramp.linearRampToValueAtTime(0,end);
 noise.connect(filter).connect(noiseGain).connect(bus);noise.start(when);noise.stop(end);
 p.seq.forEach((v,i)=>{
  const at=when+i*p.gap,until=at+p.duration,osc=ctx.createOscillator(),gain=ctx.createGain();
  osc.type=p.shape;osc.frequency.setValueAtTime(p.base*v,at);osc.frequency.exponentialRampToValueAtTime(p.base*v*(i%2?.88:1.13),until);
  gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(.081,at+Math.min(.16,p.duration*.24));
  gain.gain.exponentialRampToValueAtTime(.0001,until);osc.connect(gain).connect(bus);osc.start(at);osc.stop(until+.02);
  osc.onended=()=>{osc.disconnect();gain.disconnect();};
 });
 noise.onended=()=>{noise.disconnect();filter.disconnect();noiseGain.disconnect();bus.disconnect();panner.disconnect();};
}
export function createSpaceSignals(){
 let ctx,master,enabled=false,intent=0,heard=null,quietAt=0;
 function set(on){
  const wanted=++intent;enabled=false;
  if(!on){if(master&&ctx)master.gain.setTargetAtTime(0,ctx.currentTime,.065);return Promise.resolve(false);}
  try{
   if(!ctx){ctx=new AudioContext();master=ctx.createGain();master.gain.value=0;
    const comp=ctx.createDynamicsCompressor();comp.threshold.value=-21;comp.ratio.value=7;master.connect(comp).connect(ctx.destination);}
   return ctx.resume().then(()=>{if(wanted!==intent)return false;
    enabled=ctx.state==="running";if(enabled)master.gain.setTargetAtTime(.72,ctx.currentTime,.12);return enabled;
   }).catch(()=>false);
  }catch{return Promise.resolve(false);}
 }
 function play(name,pan=0,level=.70){
  if(!enabled||ctx.currentTime<quietAt)return false;
  renderSignal(ctx,master,name,{pan,level});quietAt=ctx.currentTime+2.7;
  return true;
 }
 function update(name,{near=false,pan=0}={}){
  if(!enabled)return;
  if(name!==heard?.name)heard={name,played:false};
  if(near&&!heard.played&&play(name,pan,.68))heard.played=true;
 }
 return {get enabled(){return enabled;},set,play,update};
}
