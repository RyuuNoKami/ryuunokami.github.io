// Real-world positions and radii are in kilometres. Sites are opt-in:
// a body can be visible and navigable without supporting a surface scene.
const landingSites=[
  {id:"moon",limit:18000,
   title:{it:"Navetta in orbita lunare",en:"Shuttle in lunar orbit"}},
  {id:"earth",limit:15000,
   title:{it:"Navetta in orbita terrestre",en:"Shuttle in Earth orbit"}},
];

export function nearbyLanding(position,bodies){
  let nearest=null,distance=Infinity;
  for(const site of landingSites){
    const body=bodies.get(site.id);
    if(!body)continue;
    const altitude=Math.hypot(...position.map((v,i)=>v-body.position[i]))-body.radius;
    if(altitude>=0&&altitude<=site.limit&&altitude<distance){nearest=site;distance=altitude;}
  }
  return nearest;
}
