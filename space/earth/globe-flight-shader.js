// Camera and ray lengths use kilometres. A scaled ellipsoid keeps the
// horizon/atmosphere intersection stable without far-plane depth precision.
export const globeFlightFragment=`
varying vec2 vScreen;
uniform sampler2D photo, relief, cloudMap, detailRelief, detailPhoto, detailSea;
uniform vec4 detailBounds,streamGrid;
uniform sampler2D streamedRelief;
uniform float streamMix;
uniform vec2 detailGrid;
uniform vec3 eye, front, rightward, upward, sunward;
uniform vec2 fov;
uniform float time,mobileLod;
const float R=6378.137;
const float Y=.9966471893;
const float PI=3.14159265359;
const vec3 squeeze=vec3(1.,1./Y,1.);
vec2 hit(vec3 p,vec3 d,float r){
 vec3 o=p*squeeze, v=d*squeeze;
 float aa=dot(v,v), b=dot(o,v);
 vec3 crossRay=cross(o,v);
 float h=aa*r*r-dot(crossRay,crossRay);
 if(h<0.)return vec2(1e8,-1.);
 return (-b+vec2(-1.,1.)*sqrt(h))/aa;
}
vec2 globeUV(vec3 p){
 float a=atan(p.y/(Y*Y),max(length(p.xz),1e-7));
 return vec2(atan(-p.z,p.x)/(2.*PI)+.5,a/PI+.5);
}
vec2 detailUV(vec3 p){
 vec2 degrees=globeUV(p)*vec2(360.,180.)-vec2(180.,90.);
 return (degrees-detailBounds.xy)/(detailBounds.zw-detailBounds.xy);
}
float detailMix(vec2 uv){
 return smoothstep(0.,.13,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
}
float decodeRelief(vec2 v){return (dot(v,vec2(65280.,255.))-32768.)*.001;}
float elevationAt(vec3 p,out float fine){
 fine=0.;
 vec2 globe=globeUV(p);
 float world=decodeRelief(texture2D(relief,globe).rg);
 float latitude=(globe.y-.5)*PI;
 if(streamMix>.001&&abs(latitude)<1.4844){
  float n=streamGrid.z;
  float x=mod(globe.x*n-streamGrid.x+n*.5,n)-n*.5;
  float y=(.5-log(tan(PI*.25+latitude*.5))/(2.*PI))*n-streamGrid.y;
  vec2 tileUV=vec2(x,y)/streamGrid.w;
  float border=min(min(tileUV.x,1.-tileUV.x),min(tileUV.y,1.-tileUV.y));
  if(border>0.){
   vec3 tex=texture2D(streamedRelief,tileUV).rgb;
   float high=decodeRelief(tex.rg);
   if(tex.b>.97&&(high>.002||world>0.)){
    fine=streamMix*smoothstep(0.,.09,border);
    world=mix(max(0.,world),max(0.,high),fine);
   }
  }
 }
 vec2 local=detailUV(p);float amount=detailMix(local);
 if(amount>0.){
  fine=mix(fine,1.,amount);
  vec2 raster=(local*(detailGrid-1.)+.5)/detailGrid;
  float nearby=decodeRelief(texture2D(detailRelief,raster).rg);
  float sea=smoothstep(.22,.80,texture2D(detailSea,local).r);
  if(sea>.95)return mix(world,-.10,amount);
  return mix(max(0.,world),max(0.,nearby),amount);
 }
 return world;
}
float elevation(vec3 p){float fine;return elevationAt(p,fine);}
float shellHeight(vec3 p){return length(p*squeeze)-R;}
float surface(vec3 p){return max(0.,elevation(p));}
// The same wave crests provide actual ray intersections and surface normals.
const vec3 swellA=vec3(.69,.17,.48),swellB=vec3(-.27,.53,.61),swellC=vec3(.71,.34,-.6);
vec3 wavePhase(vec3 p){
 float a=dot(p,swellA)*19.-time*1.52;
 float b=dot(p,swellB)*38.+time*2.35+cos(a*.37)*1.5;
 float c=dot(p,swellC)*101.-time*3.35+sin(b*.30);
 return vec3(a,b,c);
}
float waveHeight(vec3 p){return dot(sin(wavePhase(p)),vec3(.00155,.0008,.00019));}
vec3 waveSlope(vec3 p,float detail){
 vec3 v=cos(wavePhase(p));
 return v.x*swellA*.031+v.y*swellB*.030+v.z*swellC*(detail*.018);
}
float hash(vec3 p){
 p=fract(p*.1031);p+=dot(p,p.yzx+33.33);
 return fract((p.x+p.y)*p.z);
}
float noise(vec3 q){
 vec3 k=floor(q),p=fract(q);p=p*p*(3.-2.*p);
 return mix(mix(mix(hash(k),hash(k+vec3(1,0,0)),p.x),
                mix(hash(k+vec3(0,1,0)),hash(k+vec3(1,1,0)),p.x),p.y),
            mix(mix(hash(k+vec3(0,0,1)),hash(k+vec3(1,0,1)),p.x),
                mix(hash(k+vec3(0,1,1)),hash(k+vec3(1,1,1)),p.x),p.y),p.z);
}
// Correlated weather controls coverage and cloud top. Detail erodes edges
// instead of painting a flat white layer over the whole sphere.
float weather(vec3 q){
 // Recorded cloud fronts supply weather placement. Noise only adds volume.
 return texture2D(cloudMap,globeUV(q)).r;
}
float cloud(vec3 p,float h,float fineWeight){
 vec3 q=p+vec3(time*.014,0.,time*.009);
 float cover=weather(q),billow=noise(q*.079);
 float cells=.90*cover+.10*billow;
 float ceiling=2.8+3.2*smoothstep(.34,.64,cover)+1.2*billow;
 float tower=smoothstep(.43,.83,cells);
 float profile=smoothstep(1.15,1.85,h)*(1.-smoothstep(ceiling*.65,ceiling,h));
 float erosion=(1.-noise(q*.32+vec3(11.,0.,21.)))*(.29*fineWeight);
 float cumulus=profile*smoothstep(.08,.72,tower-erosion);
 vec3 wind=q*vec3(.012,.036,.053)+vec3(13.,31.,6.);
 float wisps=smoothstep(.48,.84,cover)*smoothstep(.42,.79,noise(wind))*.26*smoothstep(7.7,8.35,h)*(1.-smoothstep(9.4,10.65,h));
 return cumulus+wisps;
}
// Sample the same moving weather field used by the rendered cloud volume.
float cloudSun(vec3 p,float mu,float distance){
 if(mu<.07||distance>450.)return 1.;
 float travel=1./max(.17,mu);
 vec3 drift=vec3(time*.014,0.,time*.009);
 float low=weather(p+sunward*(3.3*travel)+drift);
 float high=weather(p+sunward*(6.1*travel)+drift);
 float coverage=smoothstep(.35,.76,.65*low+.35*high);
 return 1.-.55*coverage*smoothstep(.07,.22,mu)*(1.-smoothstep(120.,450.,distance));
}
// Four soft horizon probes, used only during nearby daylight flight.
// Sampling the displaced surface makes valleys shade under actual ridges.
float ridgeSun(vec3 p,vec3 n,float z,float distance,float fine){
 float mu=dot(n,sunward);
 if(mu<.035||mu>.78||distance>120.||fine<.05)return 1.;
 float obstruction=0.;
 for(int i=0;i<4;i++){
  float stepKm=.21*pow(2.85,float(i));
  vec3 q=p+sunward*stepKm;
  float clearance=z+shellHeight(q)-shellHeight(p)-surface(q);
  float thickness=.032+stepKm*.018;
  obstruction=max(obstruction,1.-smoothstep(-thickness,thickness,clearance));
 }
 float amount=fine*(1.-smoothstep(55.,120.,distance))*smoothstep(.035,.12,mu)*(1.-smoothstep(.59,.78,mu));
 return 1.-.69*amount*obstruction;
}
vec3 landLight(vec3 p,vec3 n,vec3 base,float z,float distance,float fine,float day,float cloudLit){
 float mu=dot(n,sunward);
 vec3 slope=n;
 if(distance<900.){
  // Pick a tangent basis that remains defined at both poles.
  vec3 axis=abs(n.y)>.97?vec3(0.,0.,1.):vec3(0.,1.,0.);
  vec3 east=normalize(cross(axis,n)),north=normalize(cross(n,east));
  float offset=mix(13.,mix(.055,.60,smoothstep(.7,60.,distance)),fine);
  float gE=(surface(p+east*offset)-surface(p-east*offset))/(2.*offset);
  float gN=(surface(p+north*offset)-surface(p-north*offset))/(2.*offset);
  slope=normalize(n-(east*gE+north*gN)*(1.-smoothstep(170.,900.,distance)));
 }
 float direct=clamp(dot(slope,sunward),0.,1.);
 vec3 sky=mix(vec3(.12,.15,.23),vec3(.48,.55,.65),day);
 vec3 sunlight=mix(vec3(.78,.35,.15),vec3(1.,.96,.89),smoothstep(.04,.40,mu));
 float skyView=mix(.73,1.,clamp(dot(n,slope),0.,1.));
 float shade=ridgeSun(p,n,z,distance,fine)*cloudLit;
 vec3 lit=base*(sky*skyView+sunlight*direct*shade*.66); return mix(lit,base*(.16+.80*day),smoothstep(230.,900.,distance));
}
vec3 seaLight(vec3 p,vec3 n,vec3 d,vec3 base,float z,float distance,float day,float cloudLit){
 float nearWeight=1.-smoothstep(.06,3.8,distance);
 float fade=1.-smoothstep(2.5,26.,distance);
 vec3 wave=waveSlope(p,1.-smoothstep(.55,4.,distance))*(.62+.38*noise(p*1.7));
 // Short wind ripples roughen the reflection without moving collision geometry.
 vec3 ripple=vec3(.77,.21,-.37);
 wave+=ripple*cos(dot(p,ripple)*720.-time*6.2+noise(p*12.)*5.)*(1.-smoothstep(.055,.34,distance))*.028;
 vec3 normal=normalize(n-fade*(wave-n*dot(wave,n)));
 float fresnel=.022+.978*pow(1.-clamp(-dot(d,normal),0.,1.),5.);
 float glint=pow(max(0.,dot(normalize(sunward-d),normal)),mix(125.,42.,fade));
 float shallowness=smoothstep(-.23,-.015,z);
 vec3 deep=vec3(.008,.045,.080),shallows=vec3(.019,.145,.154);
 vec3 water=mix(base,mix(deep,shallows,shallowness),fade*.84)*(.15+.80*day)*mix(.72,1.,cloudLit);
 vec3 reflection=mix(vec3(.021,.048,.083),vec3(.20,.36,.53),day);
 water=mix(water,reflection,fresnel*fade*.76);
 vec3 glare=mix(vec3(1.,.48,.21),vec3(.98,.94,.83),smoothstep(.06,.42,dot(n,sunward)));
 water+=glare*glint*day*cloudLit*(.40+.48*fade);
 float crest=smoothstep(.72,.93,sin(wavePhase(p).x)*.72+.28*sin(wavePhase(p).y));
 float broken=smoothstep(.52,.72,noise(p*44.+vec3(time*.23,0.,0.)));
 float foam=nearWeight*crest*broken*day*(.036+.22*shallowness);
 return mix(water,vec3(.55,.65,.66),foam);
}
vec3 spaceLight(vec3 d){
 float star=step(.99915,hash(floor(d*1700.)))*.29;
 float halo=pow(max(0.,dot(d,sunward)),52.);
 float disk=smoothstep(.999986,.999992,dot(d,sunward));
 return vec3(.0012,.0023,.0055)+star+vec3(1.,.80,.55)*(halo*.19+disk*2.9);
}
// Fixed-sample Rayleigh/Mie preview, in kilometres. One optical path handles
// luminous orbital limb, blue zenith and sunset haze, without altitude cuts.
vec3 atmosphere(vec3 d,float distanceToGround,vec3 background){
 vec2 shell=hit(eye,d,R+104.);
 float begin=max(0.,shell.x),end=min(shell.y,distanceToGround);
 if(end<=begin)return background;
 vec3 betaR=vec3(.0058,.0135,.0331),betaM=vec3(.0105);
 vec3 light=vec3(0.),depth=vec3(0.);
 float cosine=dot(d,sunward),rhoPhase=.75*(1.+cosine*cosine);
 float g=.73;
 float miePhase=(1.-g*g)/pow(max(.12,1.+g*g-2.*g*cosine),1.5)*.62;
 float previous=begin;
 // A split at closest approach concentrates the samples along the limb.
 float closest=clamp(-dot(eye*squeeze,d*squeeze)/dot(d*squeeze,d*squeeze),begin,end);
 for(int i=0;i<16;i++){
  bool first=i<8;float u=float(i-int(!first)*8+1)/8.;
  float finish=first?mix(begin,closest,1.-(1.-u)*(1.-u)):mix(closest,end,u*u);
  float ds=finish-previous;vec3 p=eye+d*((previous+finish)*.5);previous=finish;
  float alt=max(0.,shellHeight(p));
  vec3 n=normalize(p*squeeze*squeeze);float mu=dot(n,sunward);
  float rayleigh=exp(-alt/8.1),mie=exp(-alt/1.35);
  vec3 extinction=betaR*rayleigh+betaM*mie;
  vec3 trans=exp(-extinction*ds);
  float horizon=-sqrt(max(0.,1.-R*R/((R+alt)*(R+alt))));
  float lit=smoothstep(horizon-.025,horizon+.018,mu);
  float sunPath=1./max(.09,mu+.12);
  vec3 solar=exp(-(betaR*(8.1*rayleigh)+betaM*(1.35*mie))*sunPath)*lit;
  vec3 source=solar*(rhoPhase*betaR*rayleigh+miePhase*betaM*mie);
  light+=exp(-depth)*(1.-trans)*source/max(extinction,vec3(1e-8));depth+=extinction*ds;
 }
 // Mild night exposure keeps the horizon readable without turning night into day.
 vec3 ambient=vec3(.008,.015,.029)*(1.-exp(-depth.b));
 return background*exp(-depth)+light*.86+ambient;
}
float groundDistance(vec3 p,vec3 d,float altitude){
 float orbitDetail=mobileLod*smoothstep(95.,150.,altitude);
 float ocean=hit(p,d,R).x;
 if(orbitDetail>.999)return ocean>0.&&ocean<1e7?ocean:1e8;
 vec2 s=hit(p,d,R+9.1);
 if(s.y<0.)return 1e8;
 float end=min(s.y,hit(p,d,R-.04).x+.25);
 if(end<0.)end=s.y;
 float t=max(0.,s.x);
 bool waves=shellHeight(p)<.33&&hit(p,d,R+.004).x<14.;
 // Bound the near-ground step; a coarse hill still blocks the ray instead of
 // rendering through its slope. Refine the crossing when the sign changes.
 float prev=t;
 int steps=mobileLod>.5?22:32;
 for(int i=0;i<32;i++){
  if(i>=steps)break;
  vec3 q=p+d*t;
  float h=elevation(q);
  float clearance=shellHeight(q)-(waves&&h<-.06?waveHeight(q):max(0.,h));
  if(clearance<=0.){
   float a=prev,b=t;
   for(int j=0;j<7;j++){
    float m=(a+b)*.5;vec3 v=p+d*m;
    float z=elevation(v);
    if(shellHeight(v)>(waves&&z<-.06?waveHeight(v):max(0.,z)))a=m;else b=m;
   }
   float close=(a+b)*.5;
   return ocean>0.&&ocean<1e7?mix(close,ocean,orbitDetail):close;
  }
  prev=t;
  float grazing=max(.06,-dot(normalize(q),d));
  t+=max(.006,clearance*.72/max(.22,grazing));
  if(t>end)break;
 }
 // Guaranteed ocean intersection. Near-tangent land can use the coarse
 // horizon when the tracing budget is exhausted.
 return ocean>0.&&ocean<1e7?ocean:1e8;
}
void main(){
 vec3 d=normalize(front+rightward*vScreen.x*fov.x+upward*vScreen.y*fov.y);
 float altitude=shellHeight(eye),t=groundDistance(eye,d,altitude);
 vec3 col=spaceLight(d);
 if(t<1e7){
  vec3 p=eye+d*t;
  vec3 nn=normalize(p*squeeze*squeeze);
  vec2 uv=globeUV(p);
  vec3 base=texture2D(photo,uv).rgb;
  vec2 local=detailUV(p);
  float hasDetail=detailMix(local)*(1.-smoothstep(70.,340.,t));
  if(hasDetail>0.)base=mix(base,texture2D(detailPhoto,local).rgb,hasDetail);
  float fine;
  float z=elevationAt(p,fine);
  float daylight=smoothstep(-.18,.32,dot(nn,sunward));
  float cloudLit=cloudSun(p,dot(nn,sunward),t);
  vec3 terrain;
  if(z<0.){
   vec3 water=seaLight(p,nn,d,base,z,t,daylight,cloudLit);
   terrain=mix(base*(.17+.79*daylight),water,1.-smoothstep(-.075,0.,z));
  }else terrain=landLight(p,nn,base,z,t,fine,daylight,cloudLit);
  col=terrain;
 }
 col=atmosphere(d,t,col);
 vec2 cloudHit=hit(eye,d,R+10.65);
 float start=max(0.,cloudHit.x),stop=min(cloudHit.y,t);
 vec2 bottom=hit(eye,d,R+1.15);
 if(bottom.x>start)stop=min(stop,bottom.x);
 else if(bottom.y>start&&altitude<1.15)start=bottom.y;
 if(stop>start){
  float lengthRay=stop-start;
  // Distant clouds cannot resolve sub-kilometre volume. Switch smoothly to
  // integrated broad coverage, while nearby clouds remain actual ray samples.
  float farCloud=smoothstep(90.,310.,start);
  vec3 center=eye+d*((start+stop)*.5);
  vec3 cn=normalize(center*squeeze*squeeze);
  float daylight=smoothstep(-.19,.28,dot(cn,sunward));
  vec3 cloudLight=mix(vec3(.07,.10,.17),vec3(.84,.89,.94),daylight);
  float farDepth=(cloud(center,3.7,0.)*.65+cloud(center,8.9,0.)*.35)*min(lengthRay,15.)*.42;
  vec3 farCol=mix(col,cloudLight,1.-exp(-farDepth));
  if(farCloud<.999){
   int steps=mobileLod>.5?14:24;
   float ds=min(lengthRay,115.)/float(steps);
   vec3 sum=vec3(0.);float trans=1.;
   for(int i=0;i<24;i++){
    if(i>=steps)break;
    float dist=start+(float(i)+.5)*ds;
    vec3 p=eye+d*dist;
    float h=shellHeight(p),density=cloud(p,h,1.-smoothstep(18.,55.,dist));
    float op=1.-exp(-density*ds*.58*(1.-smoothstep(82.,115.,dist-start)));
    vec3 nn=normalize(p*squeeze*squeeze);
    float day=smoothstep(-.19,.28,dot(nn,sunward));
    if(op<.002)continue;
    vec3 lightProbe=p+sunward*.9;
    float occlusion=cloud(lightProbe,shellHeight(lightProbe),.35);
    float shade=clamp(.17+.49*(1.-occlusion)+.22*(1.-density)+.12*smoothstep(1.5,6.8,h),0.,1.);
    vec3 lit=mix(vec3(.023,.037,.070),mix(vec3(.22,.31,.44),vec3(1.,.96,.89),shade),day);
    sum+=trans*op*lit;trans*=1.-op;
    if(trans<.022)break;
   }
   col=mix(col*trans+sum,farCol,farCloud);
  }else col=farCol;
 }
 gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
}
`;
