import * as T from 'three'
import { footprint } from './sweep.js'

export function optics() {
  const reflected = new T.PerspectiveCamera()
  const solar = new T.OrthographicCamera(-3.7, 3.7, 3.7, -3.7, 0.05, 28)
  const mirror = new T.WebGLRenderTarget(960, 540, { samples: 2 })
  const shadow = new T.WebGLRenderTarget(1024, 1024)
  const black = new T.MeshBasicMaterial({ color: 0x000000 })
  const flip = new T.Matrix4().makeScale(1, -1, 1)
  const uniforms = {
    uRef: { value: mirror.texture },
    uOcclusion: { value: shadow.texture },
    uProject: { value: new T.Matrix4() },
    uOccProject: { value: new T.Matrix4() },
    uReflect: { value: 0 },
  }
  function draw(renderer, scene, cam, sky, ground, hardware, isEVA, light, focus, inspect) {
    if (renderer.xr.isPresenting) {
      uniforms.uReflect.value = 0
      return
    }
    const main = renderer.getRenderTarget()
    const w = Math.max(
      1,
      Math.floor(Math.min(isEVA ? Math.min(1660, renderer.domElement.width) : 800, 2048 * cam.aspect)),
    )
    mirror.setSize(w, Math.floor(w / cam.aspect))
    ground.visible = false
    if (!isEVA && !inspect) {
      hardware.root.visible = false
      scene.attach(hardware.base)
    }
    cam.updateMatrixWorld()
    reflected.copy(cam, false)
    reflected.matrix.copy(flip).multiply(cam.matrixWorld).multiply(flip)
    reflected.matrix.decompose(reflected.position, reflected.quaternion, reflected.scale)
    reflected.projectionMatrix.elements[9] *= -1
    sky.visible = isEVA
    renderer.setRenderTarget(mirror)
    renderer.render(scene, reflected)
    uniforms.uProject.value.multiplyMatrices(reflected.projectionMatrix, reflected.matrixWorldInverse)
    solar.position.copy(light.position).sub(light.target.position).normalize().multiplyScalar(12)
    solar.position.add(focus)
    solar.lookAt(focus)
    const span = inspect ? 1.5 : 3.7
    solar.left = solar.bottom = -span
    solar.right = solar.top = span
    solar.updateProjectionMatrix()
    sky.visible = false
    scene.overrideMaterial = black
    renderer.setRenderTarget(shadow)
    renderer.render(scene, solar)
    uniforms.uOccProject.value.multiplyMatrices(solar.projectionMatrix, solar.matrixWorldInverse)
    scene.overrideMaterial = null
    sky.visible = ground.visible = true
    if (!isEVA && !inspect) {
      hardware.root.attach(hardware.base)
      hardware.root.visible = true
    }
    renderer.setRenderTarget(main)
    uniforms.uReflect.value = 1
  }
  return { uniforms, draw }
}

const reflection = /*glsl*/ `
uniform mat4 uProject,uOccProject;
uniform sampler2D uRef,uOcclusion;
uniform float uReflect;
vec4 reflection(vec3 pos) {
  vec4 rp=uProject*vec4(pos,1.);
  vec2 uv=rp.xy/rp.w*.5+.5;
  if(uReflect==0.||abs(uv.x-.5)>.5||abs(uv.y-.5)>.5) return vec4(0.);
  return texture2D(uRef,uv);
}
float occlusion(vec3 pos) {
  vec2 uv=(uOccProject*vec4(pos,1.)).xy*.5+.5;
  if(uReflect==0.||abs(uv.x-.5)>.499||abs(uv.y-.5)>.499) return 0.;
  return texture2D(uOcclusion,uv).a;
}
`
export { reflection }

export function silverPlain(opt, solar, brush, sweep) {
  const { x, z, width, height, density } = footprint
  const surface = new T.Mesh(
    new T.PlaneGeometry(9600, 9600).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      uniforms: {
        ...opt.uniforms,
        uDetail: { value: 1 },
        uSun: solar,
        uBrush: { value: brush },
        uElapsed: { value: 0 },
        uSweep: { value: sweep },
        uPatch: { value: new T.Vector4(x, z, density / width, density / height) },
      },
      vertexShader: `varying vec3 p;
      void main(){p=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
      fragmentShader:
        reflection +
        /*glsl*/ `
      varying vec3 p;
      uniform vec3 uSun, uBrush;uniform float uDetail, uElapsed;
      uniform vec4 uPatch;
      uniform sampler2D uSweep;
      float hash(vec2 v) { vec3 d=fract(v.xyx*.1031); d+=dot(d,d.yzx+33.33); return fract((d.x+d.y)*d.z); }
      float grid(vec2 p,float width) {
        vec2 w=max(fwidth(p),vec2(.000001));
        vec2 t=abs(fract(p+.5)-.5);
        vec2 aa=(1.-smoothstep(vec2(width),vec2(width)+w*.8,t))*(1.-smoothstep(.12,.72,max(w.x,w.y)));
        return max(aa.x,aa.y);
      }
      void main(){
        vec3 v=normalize(cameraPosition-p);
        vec2 st=p.xz;
        vec2 cell=(st+vec2(.86,-.72))/3.55;
        float n=.5+(hash(floor(cell))-.5)*.53;
        float fine=grid((cell+.1)*vec2(8.,1.),.00035);
        float seam=grid(cell,.0011),line=grid(cell+.003,.00033);
        float d=length(p.xz-cameraPosition.xz);
        float grain=hash(gl_FragCoord.xy);
        vec4 r=reflection(p);
        float horizon=pow(1.-max(0.,v.y),7.);
        vec3 sky=mix(vec3(.16,.22,.31),vec3(.71,.79,.89),horizon);
        vec3 col=mix(r.rgb,sky,.23+.18*horizon);
        col+=vec3(.15,.20,.24)*(.6+.35*n);
        col+=vec3(1.,.76,.52)*pow(max(dot(reflect(-v,vec3(0.,1.,0.)),uSun),0.),55.)*.22;
        // A pass removes oxide only where one of the two rotating pads touched.
        // The subtle undisturbed deposit follows the long expansion joint.
        vec2 field=(p.xz-uPatch.xy)*uPatch.zw;
        vec2 packedTime=texture2D(uSweep,clamp(field,vec2(0.),vec2(1.))).rg;
        float arrival=dot(packedTime,vec2(256.,1.))*255./1024.;
        float clear=smoothstep(-.024,.055,uElapsed-arrival);
        float lane=(1.-smoothstep(.49,1.16,abs(p.z-.64)))*smoothstep(-8.,-5.8,p.x)*(1.-smoothstep(4.8,7.,p.x));
        vec2 grit=st*vec2(121.,170.);
        float dust=.5+(hash(floor(grit))-.5)*(1.-smoothstep(.3,2.,length(fwidth(grit))));
        float sediment=.57+.14*sin(st.x*2.6+st.y*6.)+.14*sin(st.y*47.+st.x*1.9)+dust*.27;
        vec3 film=vec3(.47,.466,.44)+dust*.145;
        col=mix(col,film,(1.-clear)*(.063+lane*.43*sediment));
        col=mix(col,r.rgb*.92+vec3(.047,.088,.132),clear*.78);
        float swirls=sin(arrival*61.+6.*sin(st.y*23.));
        col+=clear*.016*swirls*(1.-smoothstep(3.,10.,d));
        vec2 spill=(p.xz-uBrush.xz)*vec2(5.,3.);
        col+=vec3(.38,.73,1.)*.38*exp(-dot(spill,spill));
        col*=.94+.12*n;
        col+=.028*grain+.024*hash(floor(st*vec2(3.,8.)));
        col*=1.-fine*.15;
        col=mix(col,vec3(.032,.052,.08),.94*seam);
        col+=line*.31;
        col*=1.-occlusion(p)*.38;
        col*=.84+.16*smoothstep(.08,.78,length(p.xz-vec2(uBrush.x+.65,0.)));
        gl_FragColor=vec4(col,uDetail);
      }`,
    }),
  )
  return surface
}
