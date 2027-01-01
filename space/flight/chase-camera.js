// Local yaw/pitch, independent of flight orientation and chase zoom.
const tau=2*Math.PI;
const wrap=a=>((a+Math.PI)%tau+tau)%tau-Math.PI;
const bound=(a,min,max)=>Math.min(max,Math.max(min,a));
export function dragChaseOrbit(orbit,dx,dy){
 // Mouse drag moves the scene with the cursor, so the camera orbits opposite it.
 orbit.yaw=wrap(orbit.yaw-dx*.007);
 orbit.pitch=bound(orbit.pitch+dy*.006,-.96,.96);
}
export function chaseOffset(height,distance,orbit){
 if(!orbit||(!orbit.yaw&&!orbit.pitch))return [0,height,distance];
 const radius=Math.hypot(height,distance);
 const elevation=bound(Math.atan2(height,distance)+orbit.pitch,-1.25,1.25);
 const flat=Math.cos(elevation)*radius;
 return [flat*Math.sin(orbit.yaw),radius*Math.sin(elevation),flat*Math.cos(orbit.yaw)];
}
