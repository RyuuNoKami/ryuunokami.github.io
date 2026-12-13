export function createShuttleLook(T){
 const camera=new T.Quaternion(),target=new T.Quaternion(),delta=new T.Quaternion();
 const base=new T.Quaternion(),euler=new T.Euler();
 const pitchAxis=new T.Vector3(1,0,0),yawAxis=new T.Vector3(0,1,0);
 const point=new T.Vector3(),cap=(x,limit)=>Math.max(-limit,Math.min(limit,x));
 let engaged=false,frozen=false;
 function attitude({yaw,pitch,roll=0}){
  return base.setFromEuler(euler.set(pitch,-yaw,-roll,"YXZ"));
 }
 return {
  get engaged(){return engaged;},
  move(dx,dy,ship){
   if(frozen||!Number.isFinite(dx)||!Number.isFinite(dy))return;
   if(!engaged){target.copy(attitude(ship));camera.copy(target);engaged=true;}
   // Camera-relative rotations do not hit a fixed vertical limit.
   target.multiply(delta.setFromAxisAngle(yawAxis,-cap(dx,180)*.0053));
   target.multiply(delta.setFromAxisAngle(pitchAxis,-cap(dy,180)*.0046)).normalize();
  },
  update(dt,reduced=false){if(engaged&&!frozen)camera.slerp(target,reduced?1:1-Math.exp(-14*Math.max(0,dt)));},
  transport(yaw){
   if(!engaged||!yaw)return;
   delta.setFromAxisAngle(yawAxis,-yaw);camera.premultiply(delta);target.premultiply(delta);
  },
  direction(ship,desired=false){return point.set(0,0,-1).applyQuaternion(engaged?(desired?target:camera):attitude(ship)).toArray();},
  up(ship){return point.set(0,1,0).applyQuaternion(engaged?camera:attitude(ship)).toArray();},
  reset(){engaged=false;},
  setFrozen(value){frozen=Boolean(value);if(frozen)target.copy(camera);},
 };
}
