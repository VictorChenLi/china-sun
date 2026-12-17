import * as T from 'three'
import { phase } from './orbit.js'

// Layers are sampled at increasing depths as the eye crosses the cloud deck.
// The slant view from orbit gives way to the local street grid inside the fog.
export function atmosphere(cloudMap) {
  const stage = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const uniforms = {
    cloud: { value: cloudMap },
    t: { value: 0 },
    aspect: { value: 1 },
    glare: { value: 0 },
    cover: { value: 0 },
  }
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms,
    vertexShader: `varying vec2 coord; void main(){coord=uv*2.-1.;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
   varying vec2 coord;
   uniform sampler2D cloud;
   uniform float t,aspect,glare,cover;
   void main(){
    vec2 uv=vec2(coord.x*aspect,coord.y);
    if(glare>.5){
      float r=length(uv);
      // High cloud traverses the solar disc at the cut. Both skies use
      // this same patch, at the same time, even on the joining frame.
      vec2 cloudUV=vec2(.51,.537)+uv*vec2(.028,.042)*(1.-.31*cover);
      cloudUV+=vec2(.024*t,.003*t);
      float veil=texture2D(cloud,cloudUV).r;
      float curl=texture2D(cloud,cloudUV*2.3-vec2(.29,.63)).r;
      float wisp=smoothstep(.11,.91,veil*.81+.49*curl);
      vec3 back=mix(vec3(.57,.705,.857),vec3(.95,.604,.371),smoothstep(.25,.79,t));
      vec3 tint=mix(back,vec3(1.,.826,.648),.64*wisp+.18);
      float halo=exp(-r*1.92)+.073*exp(-abs(uv.y)*35.-r*1.2);
      tint=mix(tint,vec3(1.,.969,.829),min(1.,halo*1.6));
      tint+=vec3(.44,.281,.137)*exp(-r*7.);
      gl_FragColor=vec4(tint,clamp(cover+halo*cover*(1.-cover)*1.16,0.,1.));
      return;
    }
    float d=0.,light=0.;
    for(int i=0;i<9;++i){
      float z=float(i)*.122+.19;
      float scale=max(.084,z+.99-2.36*t);
      float a=float(i)*2.39996;
      vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*(uv*vec2(.032,.046)*scale)+vec2(.431+z*.343,.259+z*.292-.032*t);
      q.y=clamp(q.y,.01,.99);
      float body=texture2D(cloud,q).r;
      float curl=texture2D(cloud,fract(q*2.13-vec2(.05*t,.06))).r;
      float thick=smoothstep(.09,.91,body*.84+curl*.37);
      float k=thick*(1.-d)*.55;
      light+=k*(.53*body+.26*curl);
      d+=k;
    }
    float warm=.68*exp(-length(uv+vec2(.25,-.17))*1.24);
    vec3 col=mix(vec3(.084,.124,.224),vec3(.74,.79,.87),light*.86+d*.16);
    col+=warm*mix(vec3(.66,.361,.127),vec3(.24,.128,.07),smoothstep(.23,.66,t));
    col*=1.-.6*smoothstep(.28,.74,t);
    float alpha=smoothstep(0.,1.,cover*(.12+1.28*d)+cover*cover*.91);
    gl_FragColor=vec4(col,alpha);
   }`,
  })
  stage.add(new T.Mesh(new T.PlaneGeometry(2, 2), mat))
  return (renderer, aspect, p, glare = false) => {
    const k = glare
      ? phase(p, 0.13, 0.37) * (1 - phase(p, 0.5, 0.37))
      : phase(p, 0.12, 0.275) * (1 - phase(p, 0.455, 0.29))
    if (!k || renderer.xr.isPresenting) return
    uniforms.cover.value = k
    uniforms.glare.value = +glare
    uniforms.t.value = p
    uniforms.aspect.value = aspect
    renderer.autoClear = false
    renderer.render(stage, camera)
    renderer.autoClear = true
  }
}

// Match both solar discs on the same ray, then pull back to reveal Xichang.
export function followSun(cam, source, u) {
  const target = new T.Quaternion().setFromRotationMatrix(
    new T.Matrix4().lookAt(new T.Vector3(), source, cam.up),
  )
  // Keep the subject moving towards the centre in *screen* coordinates.
  // Plain slerp followed by a zoom used to send it out of frame first.
  const half = Math.tan(T.MathUtils.degToRad(cam.fov) * 0.5)
  const amount = phase(u, 0, 1)
  const next = half * Math.pow(Math.min(1, Math.tan(Math.PI / 20) / half), amount)
  cam.quaternion.slerp(target, 1 - ((1 - amount) * next) / half)
  cam.fov = 2 * T.MathUtils.radToDeg(Math.atan(next))
  cam.updateProjectionMatrix()
}
