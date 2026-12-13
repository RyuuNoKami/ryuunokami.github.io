import { moveShipOnGuide } from "./simulation.js";

const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const norm=v=>{const n=Math.hypot(...v);return n<1e-6?[1,0,0]:v.map(x=>x/n);};
const directions=[
  [0,1,0],[0,-1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1],
  ...[-1,1].flatMap(x=>[-1,1].flatMap(y=>[-1,1].map(z=>norm([x,y,z])))),
];

// Frame small worlds up close and leave a wider margin on the gas giants.
export const viewingDistance=target=>target.radius+Math.max(3.4,Math.min(11,target.radius*.8));

function clearSegment(start,end,world) {
  const edge=sub(end,start), length2=dot(edge,edge);
  if(length2<1e-9)return true;
  return world.every(body=>{
    const from=sub(body.position,start);
    const startDist=Math.hypot(...from);
    const along=dot(from,edge)/length2;
    const clearance=body.radius+2.35;
    // A ship handed back to the guide against a surface may move outward.
    if(startDist<clearance && along<=0) return true;
    const q=Math.max(0,Math.min(1,along));
    return Math.hypot(...from.map((x,i)=>x-edge[i]*q))>=clearance;
  });
}

// A tiny visibility graph is only needed when a straight shot is obstructed.
export function planTourLeg(start,target,world) {
  const view=viewingDistance(target);
  const approach=norm(sub(start,target.position));
  const approaches=[approach,...directions.slice().sort((a,b)=>dot(b,approach)-dot(a,approach))];
  const destinations=approaches.map(dir=>target.position.map((v,i)=>v+dir[i]*view))
    .filter(p=>world.every(b=>distance(p,b.position)>=b.radius+2.35));
  if(!destinations.length)return [];
  const straight=destinations.find(end=>clearSegment(start,end,world));
  if(straight)return [straight];
  const destination=destinations[0];
  const nodes=[start,destination];
  const extent=distance(start,destination);
  // Only bodies that can plausibly obstruct this leg need detour waypoints.
  for(const body of world.filter(b=>distance(b.position,start)+distance(b.position,destination)<extent+8+4*b.radius)) {
    const radius=body.radius+Math.max(6,body.radius*.50);
    for(const dir of directions) {
      const waypoint=body.position.map((v,i)=>v+dir[i]*radius);
      if(world.every(other=>distance(waypoint,other.position)>other.radius+2.35))nodes.push(waypoint);
    }
  }
  const cost=nodes.map(()=>Infinity),parent=nodes.map(()=>-1),closed=new Set();
  cost[0]=0;
  while(true) {
    let pick=-1,best=Infinity;
    for(let i=0;i<nodes.length;i++){
      const rank=cost[i]+distance(nodes[i],destination);
      if(!closed.has(i)&&rank<best){best=rank;pick=i;}
    }
    if(pick===-1)return [];
    if(pick===1){
      const path=[];
      while(pick>0){path.unshift(nodes[pick]);pick=parent[pick];}
      return path;
    }
    closed.add(pick);
    for(let i=1;i<nodes.length;i++) {
      if(closed.has(i))continue;
      const nextCost=cost[pick]+distance(nodes[pick],nodes[i]);
      if(nextCost>=cost[i]||!clearSegment(nodes[pick],nodes[i],world))continue;
      cost[i]=nextCost;parent[i]=pick;
    }
  }
}

export function wantsManualControl(input) {
  return Boolean(input.ahead||input.side||input.vertical||input.turn||input.tilt||
    input.roll||input.brake||input.scan||input.lookX||input.lookY);
}

export function createGuidedTour() {
  let active=true, targetId=null, timer=0, retry=0, path=[], observing=false;
  function reset() {targetId=null;timer=0;retry=0;path=[];observing=false;}
  return {
    get active(){return active;},
    setActive(value){if(value!==active){active=value;reset();}},
    update(ship,target,world,dt,boost=false){
      if(!active||!target||dt<=0)return false;
      if(target.id!==targetId){reset();targetId=target.id;}
      const range=distance(ship.position,target.position);
      if(observing || range<=viewingDistance(target)+1.4) {
        observing=true;
        moveShipOnGuide(ship,ship.position,target.position,world,dt,0);
        if(ship.speed<.75)timer+=dt; else timer=0;
        return timer>=1.55;
      }
      retry-=dt;
      if(path.length>1&&distance(ship.position,path[0])<1.6)path.shift();
      if(retry<=0&&(!path.length||!clearSegment(ship.position,path[0],world)
         ||(path.length===1&&distance(path[0],target.position)>viewingDistance(target)+1))) {
        path=planTourLeg(ship.position,target,world);
        retry=.45;
      }
      const waypoint=path[0];
      if(!waypoint){
        moveShipOnGuide(ship,ship.position,target.position,world,dt,0);
        return false;
      }
      const limit=path.length>1?19:boost?67:37;
      moveShipOnGuide(ship,waypoint,path.length>1?waypoint:target.position,world,dt,limit);
      return false;
    },
  };
}
