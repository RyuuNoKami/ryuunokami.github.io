const cap=(x,a,b)=>Math.max(a,Math.min(x,b));
const angles=([x,y,z])=>[Math.atan2(x,-z),Math.atan2(y,Math.hypot(x,z))];
const direction=(yaw,pitch)=>[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)];

export function makeMouseLook(){
 let yaw=0,pitch=0,aimYaw=0,aimPitch=0,engaged=false,frozen=false;
 return {
  move(dx,dy,fallback){
   if(frozen)return;
   if(!engaged){[yaw,pitch]=angles(fallback);aimYaw=yaw;aimPitch=pitch;engaged=true;}
   aimYaw+=cap(dx,-160,160)*.0053;
   aimPitch=cap(aimPitch-cap(dy,-160,160)*.0046,-1.12,1.12);
  },
  update(dt,reduced=false){
   if(frozen)return;
   const f=reduced?1:1-Math.exp(-14*Math.max(0,dt));
   yaw+=(aimYaw-yaw)*f;pitch+=(aimPitch-pitch)*f;
   if(Math.abs(yaw)>6.2832){const shift=6.283185307179586*Math.trunc(yaw/6.283185307179586);yaw-=shift;aimYaw-=shift;}
  },
  reset(){engaged=false;},
  setFrozen(value){frozen=Boolean(value);if(frozen){aimYaw=yaw;aimPitch=pitch;}},
  get engaged(){return engaged;},
  direction(fallback){return engaged?direction(yaw,pitch):fallback.slice();},
  targetDirection(fallback){return engaged?direction(aimYaw,aimPitch):fallback.slice();}
 };
}


// Keep the current look in the rotating ship's frame, then swing just
// enough to point at the new aim. This transports roll through local
// vertical/inverted flight without rebuilding a look-at from world up.
export function makeShipCameraFrame(T){
 const local=new T.Quaternion(),offset=new T.Quaternion();
 const before=new T.Vector3(),desired=new T.Vector3(),axis=new T.Vector3();
 return {
  match(vehicle,aim,out){
   desired.copy(aim).normalize();
   out.copy(vehicle).multiply(local);
   if(desired.lengthSq()<.5)return out;
   before.set(0,0,-1).applyQuaternion(out);
   if(before.dot(desired)<-1+1e-10){
    axis.set(0,1,0).applyQuaternion(out);offset.setFromAxisAngle(axis,Math.PI);
   }else offset.setFromUnitVectors(before,desired);
   out.premultiply(offset).normalize();
   local.copy(vehicle).invert().multiply(out);
   return out;
  },
  reset(){local.identity();}
 };
}

export function cameraLocalToWorld([x,y,z],{right,up,forward}){
 return right.map((value,i)=>value*x+up[i]*y-forward[i]*z);
}
