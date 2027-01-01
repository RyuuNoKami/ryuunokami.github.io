import { projectFlightAim } from "./flight-aim.js";
import { makeStars } from "../solar/starfield.js";
import * as T from "three";
import { makeShipCameraFrame } from "./mouse-look.js";
import { basis } from "./simulation.js";
import { chaseOffset } from "./chase-camera.js";
import { createPropulsion } from "../ship/propulsion.js";
import { makeSkyDome } from "../solar/sky-dome.js";
import { makeCatalogObject,beltLayer,setBodyAttitude,setCometTail } from "../solar/solar-objects.js";
import { orbitOffset } from "../solar/unity-world.js";
import { readUnityAssets, readLocalSkybox, makePlanet, makeStarfury } from "../solar/unity-assets.js";

export async function createRenderer(canvas, world) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setClearColor(0x040a17);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(60, 1, .027, 3600);
  scene.add(new T.HemisphereLight(0xc5ddff, 0x303047, 1.45));
  const light = new T.PointLight(0xffead4,3.8,0,0);
  scene.add(light);
  const assets=await readUnityAssets();

  const sky=makeStars();
  scene.add(sky);
  // Only preview the original cubemap locally; the licensed GLBs work without it.
  let dome;
  readLocalSkybox().then(cube=>{
    if(cube){dome=makeSkyDome(renderer,cube);scene.add(dome);sky.visible=false;}
  }).catch(()=>{});

  const belts=world.catalog?[beltLayer(2.1,3.3,0xbda597,{count:1250,size:.26}),
    beltLayer(30,50,0x8094aa,{count:1600,size:.27})]:[];
  if(belts.length)scene.add(...belts);
  const markerHost=canvas.ownerDocument.getElementById("skyNames"),projected=new T.Vector3(),v=new T.Vector3();
  const planets=world.bodies.map(body=>{
    const mesh=world.catalog?makeCatalogObject(assets.solar,body,{tails:true}):makePlanet(assets.solar,body);
    let nameTag=null;
    if(world.catalog&&markerHost){nameTag=canvas.ownerDocument.createElement("span");nameTag.textContent=body.label;nameTag.hidden=true;markerHost.append(nameTag);}
    scene.add(mesh.world);
    const halo=new T.Mesh(new T.RingGeometry(body.radius*1.14,body.radius*1.19,64),
      new T.MeshBasicMaterial({color:0xffcd7d,side:T.DoubleSide,transparent:true,opacity:.66,depthWrite:false}));
    scene.add(halo);
    const orbit=!world.catalog&&body.parent?makeOrbit(body):null;
    if(orbit) scene.add(orbit);
    return {body,...mesh,halo,orbit,nameTag};
  });
  const craft=makeStarfury(assets.ship);
  scene.add(craft);
  const plume=createPropulsion(scene);
  const up=new T.Vector3(),dir=new T.Vector3(),right=new T.Vector3(),at=new T.Vector3(),focus=new T.Vector3();
  const targetCamera=new T.PerspectiveCamera();
  const freeCameraFrame=makeShipCameraFrame(T),vehicle=new T.Quaternion(),cameraHeading=new T.Vector3();
  const hudForward=new T.Vector3(),hudRight=new T.Vector3(),hudUp=new T.Vector3();
  let width=0,height=0,initialized=false,lastExternal=true,boostLag=0,beaconTime=0,tourFrame=0;
  const animateBeacon=!matchMedia("(prefers-reduced-motion: reduce)").matches;
  return { render(ship,target,external,dt=0,paused=false,touring=false,orbit,viewAim=null) {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h) return;
    if(w!==width||h!==height){
      width=w;height=h;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
    }
    at.fromArray(ship.position);
    const axes=basis(ship);
    dir.fromArray(axes.forward);
    up.fromArray(axes.up);
    tourFrame=T.MathUtils.lerp(tourFrame,external&&touring?1:0,initialized?1-Math.exp(-2*dt):1);
    const boost=ship.boosting&&!paused;
    boostLag=boost?Math.min(1,boostLag+5*dt):Math.max(0,boostLag-7*dt);
    targetCamera.up.copy(up);
    targetCamera.position.copy(at);
    if(external){
      const [x,y,z]=chaseOffset(1.65+tourFrame*.45,4.75+tourFrame*.9+boostLag*1.4,orbit);
      targetCamera.position.addScaledVector(right.fromArray(axes.right),x).addScaledVector(up,y).addScaledVector(dir,-z);
    }else targetCamera.position.addScaledVector(dir,.855-boostLag*1.4*.024).addScaledVector(up,.19);
    const orbitWeight=external&&orbit?Math.min(1,5*Math.hypot(orbit.yaw,orbit.pitch)):0;
    focus.copy(at).addScaledVector(dir,20*(1-orbitWeight));
    if(viewAim){
      if(external){
       targetCamera.position.copy(at).addScaledVector(right.fromArray(viewAim),-(5+tourFrame*.9+boostLag*1.4)).addScaledVector(up,1.38);
       focus.copy(at);
      }else focus.copy(targetCamera.position).add(right.fromArray(viewAim));
      freeCameraFrame.match(vehicle.fromArray(ship.orientation),cameraHeading.subVectors(focus,targetCamera.position),targetCamera.quaternion);
    }else{
      freeCameraFrame.reset();
      targetCamera.lookAt(focus);
    }
    const follow=!external||!initialized||lastExternal!==external?1:1-Math.exp(-12*dt);
    if(lastExternal!==external)craft.userData.setInterior(!external);
    lastExternal=external;
    camera.position.lerp(targetCamera.position,follow);
    camera.quaternion.slerp(targetCamera.quaternion,follow);
    initialized=true;
    const fov=T.MathUtils.lerp(camera.fov,60+boostLag*4+(external?tourFrame*3:0),follow);
    if(Math.abs(fov-camera.fov)>.007){camera.fov=fov;camera.updateProjectionMatrix();}
    craft.position.copy(at);
    craft.quaternion.fromArray(ship.orientation);
    plume.update(ship,craft,dt,h*renderer.getPixelRatio(),external);
    if(!paused)beaconTime+=dt;
    if(world.motion)for(const belt of belts)belt.userData.orbitDays((world.epochSeconds-world.motion.start)/86400);
    for(const planet of planets){
      const b=planet.body;
      planet.world.position.fromArray(b.position);
      planet.world.visible=b.ephemerisAvailable!==false;
      setBodyAttitude(planet,b.axes,b.rotation);setCometTail(planet,b.position);
      planet.halo.position.copy(planet.world.position);
      planet.halo.visible=planet.world.visible&&b.id===target;
      if(planet.halo.visible) {
        const pulse=animateBeacon ? .5+.5*Math.sin(beaconTime*3.2) : .5;
        planet.halo.quaternion.copy(camera.quaternion);
        planet.halo.scale.setScalar(1.02+.1*pulse);
        planet.halo.material.opacity=.58+.34*pulse;
      }
      if(planet.orbit) planet.orbit.position.fromArray(world.byId.get(b.parent).position);
    }
    sky.position.copy(camera.position);
    if(dome) dome.position.copy(camera.position);
    renderer.render(scene,camera);
    if(world.catalog&&markerHost&&markerHost.dataset.enabled!=="false"){
      const occupied=[];
      const candidates=planets.map(p=>({p,range:p.world.position.distanceTo(camera.position)})).sort((a,b)=>a.range-b.range);
      for(const {p,range} of candidates){
        if(!p.nameTag)continue;
        p.nameTag.hidden=true;
        if(!p.world.visible)continue;
        p.nameTag.toggleAttribute("data-hud-target",p.body.id===target);
        const threshold=p.body.group==="Pianeta"||p.body.group==="Stella"?94:16;
        if(range>threshold||range<p.body.radius*1.04||occupied.length>=8)continue;
        v.set(0,p.body.radius*.77,0).add(p.world.position);
        projected.copy(v).project(camera);
        if(projected.z<0||projected.z>1||Math.abs(projected.x)>.88||Math.abs(projected.y)>.75)continue;
        const x=(projected.x+1)*w/2,y=(1-projected.y)*h/2;
        if(occupied.some(([a,b])=>Math.abs(a-x)<82&&Math.abs(b-y)<25))continue;
        occupied.push([x,y]);p.nameTag.hidden=false;
        p.nameTag.style.transform="translate("+x+"px,"+y+"px)";
      }
    }
    camera.getWorldDirection(hudForward);
    hudRight.set(1,0,0).applyQuaternion(camera.quaternion);
    hudUp.set(0,1,0).applyQuaternion(camera.quaternion);
    return { flightAim:projectFlightAim(camera,projected.copy(at).addScaledVector(dir,9)),position:camera.position.toArray(),forward:hudForward.toArray(),right:hudRight.toArray(),up:hudUp.toArray() };
  } };
}

function makeOrbit(body) {
  const geometry=new T.BufferGeometry();
  const coords=[];
  for(let i=0;i<192;i++){
    const t=i/192*2*Math.PI;
    coords.push(...orbitOffset(body,t),...orbitOffset(body,t+.55/192*2*Math.PI));
  }
  geometry.setAttribute("position",new T.Float32BufferAttribute(coords,3));
  return new T.LineSegments(geometry,new T.LineBasicMaterial({color:0x7094bd,transparent:true,opacity:.29}));
}
