import * as T from "three";

// Unreal exports the two console shells as one mesh. Derive two footprints
// from its vertices instead of boxing the asset and blocking the center aisle.
export function bridgeConsoleFootprints(deck, root) {
 const table=deck.getObjectByName("SM_ControlTable");
 if(!table)return [];
 root.updateWorldMatrix(true,true);
 const inverse=root.matrixWorld.clone().invert();
 const center=table.getWorldPosition(new T.Vector3()).applyMatrix4(inverse);
 const half=[[],[]],heights=[[Infinity,-Infinity],[Infinity,-Infinity]];
 const vertex=new T.Vector3(),matrix=new T.Matrix4();
 table.traverse(mesh=>{
  const positions=mesh.isMesh&&mesh.geometry.attributes.position;
  if(!positions)return;
  matrix.multiplyMatrices(inverse,mesh.matrixWorld);
  for(let i=0;i<positions.count;i++){
   vertex.fromBufferAttribute(positions,i).applyMatrix4(matrix);
   const side=Number(vertex.x>center.x);
   half[side].push([vertex.x,vertex.z]);
   heights[side][0]=Math.min(heights[side][0],vertex.y);
   heights[side][1]=Math.max(heights[side][1],vertex.y);
  }
 });
 return half.flatMap((points,i)=>{
  const polygon=convexFootprint(points);
  return polygon.length>=3?[{name:i?"ControlTableRight":"ControlTableLeft",polygon,minY:heights[i][0],maxY:heights[i][1]}]:[];
 });
}

function convexFootprint(points) {
 const sorted=points.sort(([x,z],[a,b])=>x-a||z-b);
 const chain=rows=>{
  const hull=[];
  for(const p of rows){
   while(hull.length>1){
    const [a,b]=hull.slice(-2);
    if((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>1e-8)break;
    hull.pop();
   }
   hull.push(p);
  }
  hull.pop();
  return hull;
 };
 return chain(sorted).concat(chain(sorted.reverse()));
}

// Signed distance to a convex solid footprint, negative inside.
export function distanceToFootprint(x,z,polygon) {
 let nearest=Infinity,inside=true;
 for(let i=0;i<polygon.length;i++){
  const [a,b]=polygon[i],[c,d]=polygon[(i+1)%polygon.length];
  const dx=c-a,dz=d-b,px=x-a,pz=z-b;
  const length=dx*dx+dz*dz;
  if(!length)continue;
  if(dx*pz-dz*px<0)inside=false;
  const t=Math.max(0,Math.min(1,(px*dx+pz*dz)/length));
  nearest=Math.min(nearest,Math.hypot(px-t*dx,pz-t*dz));
 }
 return inside?-nearest:nearest;
}
