import * as T from "three";
import { basis } from "./simulation.js";
import { createPropulsion } from "./propulsion.js";
import { makeSkyDome } from "./sky-dome.js";
import { orbitOffset } from "./unity-world.js";
import { readUnityAssets, readLocalSkybox, makePlanet, makeStarfury } from "./unity-assets.js";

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

  const planets=world.bodies.map(body=>{
    const mesh=makePlanet(assets.solar,body);
    scene.add(mesh.world);
    const halo=new T.Mesh(new T.RingGeometry(body.radius*1.14,body.radius*1.19,64),
      new T.MeshBasicMaterial({color:0xffcd7d,side:T.DoubleSide,transparent:true,opacity:.66,depthWrite:false}));
    scene.add(halo);
    const orbit=body.parent?makeOrbit(body):null;
    if(orbit) scene.add(orbit);
    return {body,...mesh,halo,orbit};
  });
  const craft=makeStarfury(assets.ship);
  scene.add(craft);
  const plume=createPropulsion(scene);
  const up=new T.Vector3(),dir=new T.Vector3(),at=new T.Vector3(),focus=new T.Vector3();
  const targetCamera=new T.PerspectiveCamera();
  const hudForward=new T.Vector3(),hudRight=new T.Vector3(),hudUp=new T.Vector3();
  let width=0,height=0,initialized=false,lastExternal=true,boostLag=0,beaconTime=0,tourFrame=0;
  const animateBeacon=!matchMedia("(prefers-reduced-motion: reduce)").matches;
  return { render(ship,target,external,dt=0,paused=false,touring=false) {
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
    if(external)targetCamera.position.addScaledVector(dir,-4.75-tourFrame*.9).addScaledVector(up,1.65+tourFrame*.45);
    else targetCamera.position.addScaledVector(dir,.855).addScaledVector(up,.19);
    targetCamera.position.addScaledVector(dir,-boostLag*1.4*(external?1:.024));
    focus.copy(at).addScaledVector(dir,20);
    targetCamera.lookAt(focus);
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
    for(const planet of planets){
      const b=planet.body;
      planet.world.position.fromArray(b.position);
      planet.spin.rotation.y=b.rotation;
      planet.halo.position.copy(planet.world.position);
      planet.halo.visible=b.id===target;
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
    camera.getWorldDirection(hudForward);
    hudRight.set(1,0,0).applyQuaternion(camera.quaternion);
    hudUp.set(0,1,0).applyQuaternion(camera.quaternion);
    return { position:camera.position.toArray(),forward:hudForward.toArray(),right:hudRight.toArray(),up:hudUp.toArray() };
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

function makeStars() {
  let seed=25;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const pts=[];
  for(let i=0;i<1600;i++){
    const y=rand()*2-1,a=rand()*Math.PI*2,r=1600+rand()*380,h=Math.sqrt(1-y*y)*r;
    pts.push(Math.cos(a)*h,y*r,Math.sin(a)*h);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(pts,3));
  return new T.Points(geo,new T.PointsMaterial({color:0xbad8ff,size:4.8,transparent:true,opacity:.7}));
}
