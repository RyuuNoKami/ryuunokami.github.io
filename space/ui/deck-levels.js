// Approximate elevation bands and scan limits of the authored Defender decks
// in the seat-relative frame. These select which surfaces to inspect, not what
// to draw: the visible shape comes exclusively from the live collision meshes.
const levels=[
 {id:"command",name:{it:"Ponte di comando",en:"Command deck"},range:[-2.42,-.45],anchor:-1.62,sections:[],
  bounds:[-16,-11,17,80]},
 {id:"upper",name:{it:"Ponte superiore e alloggi",en:"Upper deck and crew quarters"},range:[.70,2.64],anchor:1.55,
  sections:["forward","mid","crew-front","crew-aft"],bounds:[-16,-9,17,152]},
 {id:"technical",name:{it:"Hangar e ponte tecnico",en:"Hangar and engineering"},range:[-11.20,-4.55],anchor:-7.68,
  sections:["lower","forward","mid"],bounds:[-32,-11,33,59]},
 {id:"lower",name:{it:"Ponte inferiore",en:"Lower deck"},range:[-25.30,-20.3],anchor:-23.75,
  sections:["lower"],bounds:[-33,-10,33,59]},
];
const bridgeBounds=[-12,-12,12,12];
const detailCell=.85,previewCell=1.70;

export function availableDecks(sections){
 const loaded=sections.map(name=>name.replace(/^defender-interior-/,"").replace(/\.glb$/,""));
 return levels.flatMap(level=>{
  if(level.id==="command")return [{...level,bounds:loaded.some(x=>x==="forward"||x==="mid")?level.bounds:bridgeBounds}];
  return level.sections.some(section=>loaded.includes(section))?[level]:[];
 });
}

export function deckAt(catalog,y){
 return catalog.reduce((best,level)=>{
  const distance=level.range[0]>y?level.range[0]-y:y>level.range[1]?y-level.range[1]:0;
  if(!best||distance<best.distance)return {id:level.id,distance};
  return best;
 },null)?.id??"command";
}

export function makeDeckSampler(level,floorAt,cell=detailCell){
 const [x0,z0,x1,z1]=level.bounds,w=Math.ceil((x1-x0)/cell),h=Math.ceil((z1-z0)/cell);
 const mask=new Uint8Array(w*h),scanY=(level.range[0]+level.range[1])/2;
 const top=level.range[1]-scanY,drop=scanY-level.range[0];
 let index=0,painted=0;
 function step(limit,keepGoing=()=>true){
  const end=Math.min(mask.length,index+limit);
  for(;index<end;index++){
   const x=index%w,z=Math.floor(index/w);
   const v=floorAt(x0+(x+.5)*cell,z0+(z+.5)*cell,scanY,top,drop);
   if(Number.isFinite(v)&&v>=level.range[0]&&v<=level.range[1]){mask[index]=1;painted++;}
   if(index%8===7&&!keepGoing()){index++;break;}
  }
  return index>=mask.length;
 }
 function result(){
  // Coalesce horizontal and then vertical runs. The radar and dialog can draw
  // a room with a handful of rectangles instead of thousands of cells.
  const at=(x,z)=>x>=0&&x<w&&z>=0&&z<h&&mask[z*w+x];
  const occupied=(x,z)=>at(x,z)&&(at(x-1,z)||at(x+1,z)||at(x,z-1)||at(x,z+1));
  const rects=[],active=new Map();
  for(let z=0;z<h;z++){
   const seen=new Set();
   for(let x=0;x<w;){
    if(!occupied(x,z)){x++;continue;}
    const a=x++;
    while(x<w&&occupied(x,z))x++;
    const key=a+":"+x,existing=active.get(key);
    if(existing)existing[3]=z0+(z+1)*cell;
    else{
     const rect=[x0+a*cell,z0+z*cell,x0+x*cell,z0+(z+1)*cell];
     active.set(key,rect);rects.push(rect);
    }
    seen.add(key);
   }
   for(const key of active.keys())if(!seen.has(key))active.delete(key);
  }
  return {floors:rects,sampleCount:mask.length,painted};
 }
 return {step,result};
}

export function createDeckLevelCache(view,onReady){
 const jobs=new Map(),ready=new Map();
 let priority=null;
 const clock=()=>view.performance.now();
 const schedule="requestIdleCallback" in view?fn=>view.requestIdleCallback(fn,{timeout:70}):fn=>view.setTimeout(fn,32);
 let revision=null,scheduled=false;
 function advance(deadline){
  scheduled=false;
  const job=jobs.get(priority)??jobs.values().next().value;
  if(!job)return;
  const start=clock();
  const maxMs=deadline?.didTimeout?1.8:3.2;
  const more=()=>clock()-start<maxMs&&(!deadline||deadline.didTimeout||deadline.timeRemaining()>1);
  if(job.sampler.step(80,more)){
   ready.set(job.id,{...job.sampler.result(),detail:job.detail});
   if(job.detail)jobs.delete(job.id);
   else{job.detail=true;job.sampler=makeDeckSampler(job.deck,job.floorAt);}
   onReady();
  }
  queue();
 }
 function queue(){if(jobs.size&&!scheduled){scheduled=true;schedule(advance);}}
 return {
  setRevision(value){if(value!==revision){revision=value;priority=null;jobs.clear();ready.clear();}},
  get(id){return ready.get(id);},
  request(deck,floorAt,preferred=false){
   if(!deck||!floorAt)return;
   if(preferred)priority=deck.id;
   if(ready.has(deck.id)||jobs.has(deck.id))return;
   jobs.set(deck.id,{id:deck.id,deck,floorAt,detail:false,sampler:makeDeckSampler(deck,floorAt,previewCell)});queue();
  },
 };
}
