// Scene constants mirrored from PortfolioSpace's SolarSystem and Navicella
// prefabs. Divide Unity distances by BodyScale and reflect its Z axis for WebGL.
const radians = Math.PI / 180;
const scale = 5;
const rows = [
  // id, exact GLB mesh, radius, orbit axis/eccentricity/inclination/node/periapsis,
  // starting anomaly, axial tilt, orbit/spin period, rotation direction, parent
  ["sun","Object_56",15,0,0,0,0,0,0,7.25,1,27,1,null],
  ["mercury","Object_5",.35,11,.2056,7,48.3,29.1,35,.03,88,58.6,1,"sun"],
  ["venus","Object_8",.85,17,.0068,3.39,76.7,54.9,110,177.4,224.7,243,-1,"sun"],
  ["earth","Object_11",.9,24,.0167,0,0,102.9,180,23.44,365.25,1,1,"sun"],
  ["moon","Object_34",.25,3.2,.0549,5.14,125.1,318.1,250,6.68,27.32,27.32,1,"earth"],
  ["mars","Object_14",.5,34,.0934,1.85,49.6,286.5,15,25.19,687,1.03,1,"sun"],
  ["jupiter","Object_17",2.4,55,.0489,1.3,100.5,273.9,80,3.13,4332.6,.41,1,"sun"],
  ["saturn","Object_20",2,75,.0565,2.49,113.7,339.4,135,26.73,10759,.44,1,"sun"],
  ["uranus","Object_25",1.5,95,.0457,.77,74,96.9,205,97.77,30687,.72,-1,"sun"],
  ["neptune","Object_28",1.45,115,.0113,1.77,131.8,273.2,300,28.32,60190,.67,1,"sun"],
];
export const unitySpawn = [4880.3/200,6.402/200,-23186.7/200];
export const unityDaysPerSecond = .0001 * 200;
export const routeBodies = { core:"earth", missions:"jupiter", case:"mars", loadout:"saturn", signals:"venus", comms:"neptune" };

const aboutY = ([x,y,z], a) => [x*Math.cos(a)+z*Math.sin(a),y,-x*Math.sin(a)+z*Math.cos(a)];
const aboutZ = ([x,y,z], a) => [x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a),z];

export function orbitOffset(body, angle) {
  let anomaly = angle;
  for(let i=0;i<8;i++) anomaly -= (anomaly-body.ecc*Math.sin(anomaly)-angle)/(1-body.ecc*Math.cos(anomaly));
  const a = body.axis*scale;
  const p = [a*(Math.cos(anomaly)-body.ecc),0,a*Math.sqrt(1-body.ecc**2)*Math.sin(anomaly)];
  const [x,y,z] = aboutY(aboutZ(aboutY(p,body.peri*radians),body.incl*radians),body.node*radians);
  return [x,y,-z];
}

export function makeWorld() {
  const bodies=rows.map(([id,mesh,r,axis,ecc,incl,node,peri,phase,tilt,period,spin,dir,parent]) => ({
    id,mesh,radius:r*2,axis,ecc,incl,node,peri,phase,tilt,period,spin,dir,parent,
    position:[0,0,0], rotation:0,
  }));
  const byId=new Map(bodies.map(body=>[body.id,body]));
  const world = { bodies, byId, update(day) {
    for(const body of bodies) {
      const parent=byId.get(body.parent)?.position || [0,0,0];
      const offset=orbitOffset(body,body.phase*radians+day/body.period*Math.PI*2);
      for(let i=0;i<3;i++) body.position[i]=parent[i]+offset[i];
      body.rotation = -day/body.spin*Math.PI*2*body.dir;
    }
  } };
  world.update(0);
  return world;
}
