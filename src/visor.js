import * as T from 'three'
import { radiance } from './space.js'

// The visor and its image on the foil use their own incident view rays.
// Reuse the orbital sky so highlights move with both the head and viewer.
export function goldVisor(sky) {
  return new T.ShaderMaterial({
    uniforms: sky,
    vertexShader: `
      varying vec3 vNormalW,vPlace;
      void main() {
        vPlace=(modelMatrix*vec4(position,1.)).xyz;
        vNormalW=mat3(modelMatrix)*normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(vPlace,1.);
      }`,
    fragmentShader:
      radiance +
      `
      varying vec3 vNormalW,vPlace;
      void main() {
        vec3 eye=normalize(cameraPosition-vPlace);
        vec3 N=normalize(vNormalW);
        vec3 ray=reflect(-eye,N);
        float facing=sat(dot(eye,N));
        float film=1.-smoothstep(-.017,.013,ray.y);
        vec3 skyRay=vec3(ray.x,abs(ray.y),ray.z);
        vec3 env=spaceColor(skyRay);
        vec2 ground=vPlace.xz+ray.xz*vPlace.y/max(.012,abs(ray.y));
        vec2 st=(ground+vec2(.86,-.72))/3.55;
        vec2 w=max(fwidth(st),vec2(.0002));
        vec2 lines=(1.-smoothstep(vec2(.0),w,abs(fract(st+.5)-.5)))*(1.-smoothstep(vec2(.1),vec2(.6),w));
        float seams=max(lines.x,lines.y);
        float grazing=exp(-abs(ray.y)*12.);
        vec3 gold=mix(vec3(.995,.69,.285),vec3(1.,.87,.59),pow(1.-facing,3.));
        vec3 foil=env*.61+vec3(.4,.336,.24)+.28*grazing;
        vec3 exterior=mix(env*1.08+.018,foil*(1.-.27*seams),film);
        vec3 col=gold*(exterior+vec3(.105,.082,.047)+.56*grazing);
        col+=vec3(.38,.59,.88)*pow(1.-facing,4.);
        float shine=max(0.,dot(skyRay,uSun));
        col+=vec3(1.,.84,.54)*pow(shine,168.)*.72;
        col+=.015*(hash(gl_FragCoord.xy)-.5);
        gl_FragColor=vec4(col,1.);
      }`,
  })
}

// The lamp geometry is also visible in the planar reflection pass.
export function instrument(body) {
  const lamps = []
  const geometry = new T.CircleGeometry(0.0103, 24)
  for (let i = 0; i < 2; i++) {
    const led = new T.Mesh(geometry, new T.MeshBasicMaterial({ color: 0x151c23 }))
    led.name = i ? '清洁机自检灯' : '清洁机就绪灯'
    led.position.set(0.045 + 0.035 * i, 1.304, 0.2855)
    body.add(led)
    lamps.push(led)
  }
  const dim = new T.Color(0x253039),
    green = new T.Color(0x75ffe4),
    amber = new T.Color(0xffad38)
  return (t, check, look) => {
    const progress = T.MathUtils.smoothstep(t, 8.69, 8.78) - T.MathUtils.smoothstep(t, 9.785, 9.855)
    const on = Math.max(1 - check, T.MathUtils.smoothstep(t, 9.79, 9.88)) * (1 - look)
    lamps[0].material.color.copy(dim).lerp(green, on)
    lamps[1].material.color.copy(dim).lerp(amber, progress * (0.82 + 0.18 * Math.cos(16 * t)))
  }
}
