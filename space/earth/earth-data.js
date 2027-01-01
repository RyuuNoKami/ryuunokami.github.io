// Kilometres, north-positive geodetic latitude, east-positive longitude.
export const EARTH_A=6378.137, EARTH_F=1/298.257223563, EARTH_E2=EARTH_F*(2-EARTH_F);
const rad=Math.PI/180;
const clamp=t=>Math.max(0,Math.min(1,t));
export function ease(value){const t=clamp(value);return t*t*t*(t*(6*t-15)+10);}
export function ellipsoid(lat,lon,height=0){
 const a=lat*rad,l=lon*rad,s=Math.sin(a),c=Math.cos(a),N=EARTH_A/Math.sqrt(1-EARTH_E2*s*s);
 return [(N+height)*c*Math.cos(l),(N*(1-EARTH_E2)+height)*s,-(N+height)*c*Math.sin(l)];
}
const stages=[
 {until:0,lat:36.4,lon:7.8,alt:12300,dip:78,bearing:57},
 {until:.23,lat:39.7,lon:12.70,alt:860,dip:49,bearing:56},
 {until:.48,lat:40.56,lon:13.896,alt:58,dip:29,bearing:64},
 {until:.75,lat:40.640,lon:14.075,alt:7.6,dip:15,bearing:64},
 {until:.90,lat:40.794,lon:14.214,alt:1.55,dip:11,bearing:55},
 {until:1,lat:40.8204,lon:14.2396,alt:.34,dip:7.5,bearing:34},
];
export function napoliFlight(t){
 t=clamp(t);
 const i=Math.max(1,stages.findIndex(x=>x.until>=t));
 const a=stages[i-1],b=stages[i];
 const width=b.until-a.until,f=(t-a.until)/width;
 function at(key, transform=x=>x){
  const value=j=>transform(stages[j][key]);
  const secant=j=>(value(j+1)-value(j))/(stages[j+1].until-stages[j].until);
  const tangent=j=>{
   if(j===0||j===stages.length-1)return 0;
   const p=secant(j-1),q=secant(j);
   return p*q<=0?0:2*p*q/(p+q);
  };
  return (2*f**3-3*f*f+1)*value(i-1)+(f**3-2*f*f+f)*width*tangent(i-1)
   +(-2*f**3+3*f*f)*value(i)+(f**3-f*f)*width*tangent(i);
 }
 return {lat:at("lat"),lon:at("lon"),alt:Math.exp(at("alt",Math.log)),dip:at("dip"),bearing:at("bearing")};
}
export const lodBands=[[380,180],[105,56],[32,17],[9,3.8]];
export function regionalLOD(alt){
 let level=0,factor=1;
 for(const [start,end] of lodBands){
  if(alt>=start)break;
  level++;factor=ease((start-alt)/(start-end));
  if(factor<1)break;
 }
 return {level,factor};
}
export function localElevation(spec,buffer){
 const {north,south,west,east,width,height}=spec;
 if(buffer.byteLength!==width*height*2)throw Error("Dimensione DEM non valida");
 const samples=new DataView(buffer);
 const at=(i,j)=>samples.getInt16(2*(j*width+i),true);
 return (lat,lon)=>{
  const x=clamp((lon-west)/(east-west))*(width-1),y=clamp((north-lat)/(north-south))*(height-1);
  const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,k=Math.min(i+1,width-1),m=Math.min(j+1,height-1);
  return ((at(i,j)*(1-u)+at(k,j)*u)*(1-v)+(at(i,m)*(1-u)+at(k,m)*u)*v)/1000;
 };
}
// Exact interpolation on the two triangles making up the previous grid cell.
export function coarseValue(array,nx,ny,u,v,k){
 const x=u*nx,y=v*ny,i=Math.min(nx-1,Math.floor(x)),j=Math.min(ny-1,Math.floor(y));
 const a=x-i,b=y-j,idx=(j*(nx+1)+i)*3+k;
 const p=array[idx],q=array[idx+3],r=array[idx+(nx+1)*3],s=array[idx+(nx+2)*3];
 return a+b<=1 ? p*(1-a-b)+q*a+r*b : s*(a+b-1)+q*(1-b)+r*(1-a);
}
