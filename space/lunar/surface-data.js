export const moonSurface=Object.freeze({
  name:"Luna",width:1440,height:720,referenceRadiusKm:1737.4,
  zeroSampleRadiusKm:1727.4,kmPerSample:.0005,
});
export const wrapLongitude=lon=>((lon+180)%360+360)%360-180;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export function readU16LE(buffer,width,height){
  if(buffer.byteLength!==width*height*2)throw new Error("Unexpected elevation map size");
  const input=new DataView(buffer),result=new Uint16Array(width*height);
  for(let i=0;i<result.length;i++)result[i]=input.getUint16(i*2,true);
  return result;
}
export function elevationSampler(spec,samples){
  const {width:w,height:h,referenceRadiusKm,zeroSampleRadiusKm,kmPerSample}=spec;
  const at=(x,y)=>samples[y*w+((x%w+w)%w)];
  const polar=[0,h-1].map(y=>samples.subarray(y*w,(y+1)*w).reduce((a,v)=>a+v,0)/w);
  return (lat,lon)=>{
    const x=(wrapLongitude(lon)+180)*w/360-.5, y=clamp((90-lat)*h/180-.5,0,h-1);
    const x0=Math.floor(x),y0=Math.floor(y),a=x-x0,b=y-y0,y1=Math.min(h-1,y0+1);
    const sample=(1-b)*(at(x0,y0)*(1-a)+at(x0+1,y0)*a)+b*(at(x0,y1)*(1-a)+at(x0+1,y1)*a);
    const pole=clamp((Math.abs(lat)-(90-90/h))*h/90,0,1);
    return zeroSampleRadiusKm+kmPerSample*(sample*(1-pole)+polar[lat>=0?0:1]*pole)-referenceRadiusKm;
  };
}
export function smootherProgress(value){
  const t=clamp(value,0,1);
  return t*t*t*(t*(6*t-15)+10);
}
export function descentAltitude(progress,startKm=2500){
  return Math.expm1(Math.log1p(startKm/.035)*(1-smootherProgress(progress)))*.035;
}
