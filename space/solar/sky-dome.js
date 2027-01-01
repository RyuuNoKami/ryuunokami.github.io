import * as T from "three";

// Reproject the local Unity faces once into an equirectangular panorama.
// Sample neighbouring directions only at face boundaries to soften edges
// without making the whole starfield blurry.
export function makeSkyDome(renderer,cube) {
  const target=new T.WebGLRenderTarget(3072,1536,{depthBuffer:false,stencilBuffer:false,
    minFilter:T.LinearFilter,magFilter:T.LinearFilter,wrapS:T.RepeatWrapping});
  const material=new T.ShaderMaterial({
    depthTest:false,depthWrite:false,uniforms:{faces:{value:cube}},
    vertexShader:`
      varying vec2 panoUv;
      void main(){panoUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}
    `,
    fragmentShader:`
      uniform samplerCube faces;
      varying vec2 panoUv;
      const float PI=3.141592653589793;
      void main(){
        float phi=panoUv.x*2.0*PI, lat=(panoUv.y-0.5)*PI;
        // Match SphereGeometry's UV orientation and the Unity cubemap axis flip.
        vec3 dir=vec3(cos(phi)*cos(lat),sin(lat),sin(phi)*cos(lat));
        vec3 boxes=abs(dir);
        float high=max(boxes.x,max(boxes.y,boxes.z));
        float second=max(min(boxes.x,boxes.y),max(min(boxes.x,boxes.z),min(boxes.y,boxes.z)));
        float seam=1.0-smoothstep(0.0,0.072,high-second);
        vec3 base=textureCube(faces,dir).rgb;
        if(seam>0.0){
          vec3 a=normalize(cross(dir,abs(dir.y)<0.95?vec3(0.0,1.0,0.0):vec3(1.0,0.0,0.0)));
          vec3 b=cross(dir,a);
          vec3 feather=(textureCube(faces,normalize(dir+a*0.035)).rgb
            +textureCube(faces,normalize(dir-a*0.035)).rgb
            +textureCube(faces,normalize(dir+b*0.035)).rgb
            +textureCube(faces,normalize(dir-b*0.035)).rgb)*0.25;
          base=mix(base,feather,seam);
        }
        gl_FragColor=vec4(base,1.0);
      }
    `,
  });
  const scene=new T.Scene(), quad=new T.Mesh(new T.PlaneGeometry(2,2),material);
  quad.frustumCulled=false;
  scene.add(quad);
  const old=renderer.getRenderTarget();
  try{
    renderer.setRenderTarget(target);
    renderer.render(scene,new T.OrthographicCamera(-1,1,1,-1,0,1));
  }catch(error){target.dispose();throw error;}
  finally{
    renderer.setRenderTarget(old);
    quad.geometry.dispose();
    material.dispose();
    cube.dispose();
  }
  const dome=new T.Mesh(new T.SphereGeometry(2900,48,32),new T.MeshBasicMaterial({
    map:target.texture,side:T.BackSide,depthTest:false,depthWrite:false,toneMapped:false,
  }));
  dome.frustumCulled=false;
  dome.renderOrder=-100;
  return dome;
}
