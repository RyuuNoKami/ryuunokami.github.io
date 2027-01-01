import * as T from "three";
import { loadSceneAsset } from "../assets/scene-assets.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const base = new URL("../assets/",import.meta.url);
const loader=new GLTFLoader();

export async function readSolarAssets() {
  const solar=await loadSceneAsset(loader,"solar",new URL("solar-system.glb",base));
  return solar.scene;
}

export async function readUnityAssets() {
  const [solar,ship]=await Promise.all([
    loadSceneAsset(loader,"solar",new URL("solar-system.glb",base)),
    loadSceneAsset(loader,"classic",new URL("super-starfury.glb",base)),
  ]);
  return { solar:solar.scene, ship:ship.scene };
}

export async function readLocalSkybox() {
  const root = new URL("local-skybox/",base);
  const marker = await fetch(new URL("ready.json",root));
  if(!marker.ok) return null;
  // Unity's world +Z points into Three's -Z after the scene conversion.
  const sides=["Right","Left","Up","Down","Back","Front"];
  const sky=await new T.CubeTextureLoader().setPath(root.href).loadAsync(sides.map(side=>side+".webp"));
  sky.colorSpace=T.SRGBColorSpace;
  return sky;
}

export function makePlanet(model, body, {rings=true}={}) {
  const raw=model.getObjectByName(body.mesh);
  if(!raw?.isMesh) throw new Error("Missing Unity mesh "+body.mesh);
  const world=new T.Group();
  const axis=new T.Group();
  axis.rotation.z=body.tilt*Math.PI/180;
  const spin=new T.Group();
  const mesh=raw.clone(false);
  mesh.position.set(0,0,0);
  mesh.rotation.set(0,0,0);
  mesh.scale.setScalar(body.radius);
  if(body.id==="sun") {
    const m=mesh.material;
    mesh.material=new T.MeshBasicMaterial({map:m.map||m.emissiveMap,color:m.map||m.emissiveMap?0xffffff:0xff9d42});
  }
  spin.add(mesh);
  if(body.id==="saturn"&&rings) {
    const ring=model.getObjectByName("Object_22")?.clone(false);
    if(!ring) throw new Error("Missing Unity Saturn ring");
    ring.position.set(-.010119472,-.067308605,0).multiplyScalar(body.radius);
    ring.rotation.set(0,0,-.35055);
    ring.scale.setScalar(1.7387366*body.radius);
    spin.add(ring);
  }
  axis.add(spin); world.add(axis);
  return { world, spin };
}

export function makeStarfury(source) {
  const ship=(source.getObjectByName("RootNode")||source).clone(true);
  const hull=[],glass=[];
  const innerGlass=new T.MeshBasicMaterial({
    color:0x9bdcff, transparent:true, opacity:.15, depthWrite:false, side:T.DoubleSide,
  });
  ship.traverse(node=>{
    if(node.isCamera || node.isLight || /^(Main.?Thrust|Engine.?Light)/i.test(node.name)) node.visible=false;
    if(!node.isMesh || !node.visible) return;
    if(/^Glass_/i.test(node.name)) glass.push({node,exterior:node.material});
    else hull.push(node);
  });
  const group=new T.Group(), oriented=new T.Group();
  // Use the Unity prefab's underlying model, not the Sketchfab preview pose.
  oriented.add(ship);
  const box=new T.Box3().setFromObject(oriented);
  if(box.isEmpty()) throw new Error("Empty Unity ship asset");
  const size=box.getSize(new T.Vector3()), center=box.getCenter(new T.Vector3());
  ship.position.sub(center);
  oriented.rotation.y = Math.PI; // glTF nose +Z; flight forward -Z.
  oriented.scale.setScalar(2.4/Math.max(size.x,size.y,size.z));
  group.add(oriented);
  group.userData.setInterior=interior=>{
    for(const node of hull) node.visible=!interior;
    for(const {node,exterior} of glass) node.material=interior?innerGlass:exterior;
  };
  return group;
}
