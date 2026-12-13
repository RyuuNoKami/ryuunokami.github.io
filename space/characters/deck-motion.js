const jumpSpeed=3.0,gravity=10.4,landingTime=.22;
export const deckWalkSpeed=1.65,deckRunSpeed=3.10;

export function makeDeckJump(){
 let held=false,y=0,velocity=0,land=0;
 return {
  reset(){held=false;y=velocity=land=0;},
  update(dt,jump,clearance=Infinity){
   const tapped=jump&&!held;held=jump;
   if(dt<=0)return this.state();
   land=Math.max(0,land-dt);
   if(tapped&&y===0&&clearance>.10){velocity=jumpSpeed;land=0;}
   if(y>0||velocity>0){
    const previous=y;
    y+=velocity*dt-.5*gravity*dt*dt;
    velocity-=gravity*dt;
    if(y>clearance){y=Math.max(0,clearance);velocity=Math.min(0,velocity);}
    if(y<=0){
     if(previous>0||clearance<=0){velocity=0;land=landingTime;}
     y=0;
    }
   }
   return this.state();
  },
  state:()=>({jumpY:y,jumpPhase:y>0?(velocity>0?"Jump":"Fall"):land>0?"Land":null})
 };
}
