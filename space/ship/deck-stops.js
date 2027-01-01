// Authored locations in the original Defender's ship-local frame.
// The live floor solver resolves the final height after their section is loaded.
export const hangarBoarding=Object.freeze({id:"hangar",x:-5.05,z:-.30,elevation:-10.28,yaw:-Math.PI/2});
const stations=[
 {id:"seat",x:0,z:-.57,offset:0,yaw:Math.PI},
 {id:"window",x:0,z:-4.68,offset:-.46,yaw:0},
 {id:"aft",x:0,z:13,offset:-.8,yaw:Math.PI},
 {id:"crew",x:0,z:30,elevation:1.39,yaw:Math.PI},
 hangarBoarding,
 {id:"engineering",x:1,z:14,elevation:-9.54,yaw:0},
 {id:"lower",x:0,z:20,elevation:-24.23,yaw:Math.PI}
];
export const canSitAtBridge=({x,y,z,jumpY=0},seatY)=>
 Math.hypot(x,z)<1.50&&Math.abs(y-seatY)<.55&&jumpY<=.06;
export function getDeckStops(nav,seatY){
 return stations.flatMap(s=>{
  const base=s.elevation??seatY+s.offset;
  const drift=s.elevation===undefined?.56:.19;
  const y=nav.floorAt(s.x,s.z,base,drift,drift);
  if(!Number.isFinite(y))return [];
  if(s.elevation!==undefined&&!nav.safeStandingPoint?.(s.x,y,s.z))return [];
  return [{...s,y}];
 });
}
