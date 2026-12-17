import * as T from 'three'
import { radiance } from './space.js'
import { reflection } from './optics.js'
import { R } from './orbit.js'

const TAU = Math.PI * 2
export const height = (x, z) => 0

// Clip cells against their neighbours' bisectors and a circular outer rail.
// This avoids ragged rows of incomplete hexagons along the rim.
function clip(shape, a, b, c) {
  const out = []
  let p = shape.at(-1),
    l = a * p[0] + b * p[1] - c
  for (const v of shape) {
    const m = a * v[0] + b * v[1] - c
    if (l < 0 !== m < 0)
      out.push([p[0] + ((v[0] - p[0]) * l) / (l - m), p[1] + ((v[1] - p[1]) * l) / (l - m)])
    if (m < 0) out.push(v)
    p = v
    l = m
  }
  return out
}
export function cells() {
  const seeds = []
  for (let a = -8; a <= 8; a++)
    for (let b = -8; b <= 8; b++) {
      const ring = Math.max(Math.abs(a), Math.abs(b), Math.abs(a + b))
      if (ring > 8) continue
      let x = a + b * 0.5,
        z = b * Math.sqrt(0.75)
      const w = ring / 8
      const r = 1.267 * (1 - w * w * w) + (ring ? ring / Math.hypot(x, z) : 1) * 1.194 * w * w * w
      seeds.push([x * r, z * r])
    }
  const border = Array.from({ length: 192 }, (_, i) => [
    R * Math.cos((TAU * i) / 192),
    R * Math.sin((TAU * i) / 192),
  ])
  return seeds.map(([x, z], i) => {
    let shape = border
    for (const [u, v] of seeds) {
      const a = u - x,
        b = v - z
      if ((a || b) && a * a + b * b < 9) shape = clip(shape, a, b, (u * u + v * v - x * x - z * z) * 0.5)
    }
    const radius = Math.hypot(x, z)
    const seed = (i * 47.3123) % 1
    return {
      x,
      z,
      radius,
      shape,
      seed,
      delay: (0.73 * radius) / R + 0.05 * seed + 0.023 * Math.sin(Math.atan2(z, x) * 3),
    }
  })
}

const vert = /*glsl*/ `
attribute vec4 aCell;
attribute float aDist;
attribute vec3 aFold;
uniform float uOpen,uFocus;
varying vec3 vPos;
varying vec4 vPanel;
varying float vEdge;
varying vec2 vSlope;
void main(){
  float t=smoothstep(0.,.218,uOpen-aCell.w);
  // The hexagonal pleats release outward. Every pair of facets
  // shares a ridge, and the outer edge stays seated on the frame.
  vec2 p=mix(aCell.xy,position.xz,t);
  float folding=(1.-uFocus)*.028*sin(aCell.z*52.)*t;
  float tension=sqrt(max(0.,1.-t*t))*(1.-smoothstep(.5,1.,t));
  float lift=aFold.x*tension;
  vec3 v=vec3(p.x,lift+(p.y-aCell.y)*sin(folding),p.y);
  vSlope=aFold.yz*tension/max(.005,t);
  vPos=v;
  vPanel=vec4(aCell.xyz,folding); vEdge=aDist*t;
  gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);
}`

const frag =
  reflection +
  radiance +
  /*glsl*/ `
uniform vec3 uFocalPoint;
uniform vec4 uScan;
uniform float uFocus;
varying vec3 vPos;
varying vec4 vPanel;
varying float vEdge;
varying vec2 vSlope;
float grid(vec2 p,float strength){
  vec2 width=max(fwidth(p),vec2(.0001));
  vec2 d=abs(fract(p+.5)-.5);
  vec2 g=(1.-smoothstep(vec2(0.),width,d))*(1.-smoothstep(vec2(.23),vec2(.85),width));
  return max(g.x,g.y)*strength;
}
void main(){
  vec3 eye=normalize(cameraPosition-vPos);
  vec2 p=vPos.xz;
  vec2 tile=p-vPanel.xy;
  float seed=vPanel.z;
  vec2 dev=vec2(hash(vPanel.xy+3.891),hash(vPanel.xy+8.241))-.5;
  float crease=grid(p*vec2(12.,4.),.12)+grid(p*vec2(48.,16.),.065);
  vec2 lines=floor((p+10.)*vec2(12.,4.));
  float sheet=hash(lines)-.5;
  float wave=sin(tile.y*24.+tile.x*3.)*.0017+sin(p.x*7.+p.y*2.)*.002;
  // Optical normals in mirror space. Film deployment is finished before tracking.
  vec3 N=normalize(uSun+normalize(uFocalPoint-vPos));
  N=normalize(N+vec3(.055*(1.-uFocus)*dev.x-vSlope.x,0.,-sin(vPanel.w)-vSlope.y));
  vec3 d=reflect(-eye,N);
  bool front=dot(eye,N)>0.;
  float a=length(d-uSun);
  float grain=hash(gl_FragCoord.xy)-.5;
  float patina=textureLod(uCloud,uv(d)*2.4,2.).r;
  float fres=sq(1.-abs(dot(N,eye)));
  vec3 c;
  if(front){
    vec3 tin=vec3(.108,.158,.227)*(.45+patina)+vec3(.26,.36,.50)*fres;
    c=spaceColor(d)*.91+tin+vec3(.09,.077,.064)*N.y;
    c+=vec3(.9,.59,.30)*.28*exp(-a*9.);
    c*=.955+dev.y*.16+seed*.055+sheet*.085;
    c+=wave*3.+grain*.017;
    vec2 q=(p-uScan.xy)/max(.001,uScan.z);
    c+=uScan.w*vec3(.44,.84,1.)*(.33*exp(-dot(q,q)*1.55)+.85*exp(-q.x*q.x*1.8-q.y*q.y*370.));
  }else{
    c=vec3(.071,.112,.187)*(.56+seed*.78+patina*.22+fres)+galaxy(d)*.75;
  }
  c*=1.-crease;
  c=min(c,vec3(.78))+.22*(1.-exp(-max(c-.78,vec3(0.))*4.54));
  float hub=length(p);
  c*=.55+.45*smoothstep(.24,.66,hub);
  float w=max(fwidth(vEdge),.0001);
  float rail=abs(hub-9.90);
  c*=.35+.65*smoothstep(.012,.022+w,rail);
  c+=.18*(1.-smoothstep(.0,.008+w,abs(hub-9.852)));
  // Secured film edge, dark expansion joint, polished rim and small clamps.

  float gap=1.-smoothstep(.007-w*.37,.011+w*.90,vEdge);
  float lip=1.-smoothstep(.001,.003+w*.7,abs(vEdge-.011));
  float clampLine=1.-smoothstep(.001,.0025+w,abs(vEdge-.029));
  float pitch=(tile.x+tile.y*.71)*17.;
  float bolts=mix(step(.86,fract(pitch)),.14,smoothstep(.14,.64,fwidth(pitch)))*(1.-smoothstep(.018,.024,vEdge));
  c=mix(c,vec3(.015,.029,.05),gap*.95);
  c+=lip*vec3(.71,.79,.86)*(.035+.24*seed)+clampLine*.053+bolts*.13;
  vec4 ref=reflection(vPos);
  if(front) c=mix(c,sqrt(ref.rgb)*.83,ref.a*.75);
  c*=1.-occlusion(vPos)*.59;

  gl_FragColor=vec4(c,1.);
}`

export function reflector(maps, opt, skyUniforms) {
  const panels = cells(),
    pos = [],
    meta = [],
    edge = [],
    fold = [],
    truss = []
  for (const { x, z, shape, seed, delay } of panels) {
    for (let i = 0; i < shape.length; i++) {
      const [ax, az] = shape[i],
        [bx, bz] = shape[(i + 1) % shape.length]
      const len = Math.hypot(bx - ax, bz - az)
      if (len < 0.0001) continue
      const span = Math.abs((ax - x) * (bz - z) - (az - z) * (bx - x)) / len
      const normalX = (bz - az) / len,
        normalZ = (ax - bx) / len
      const steps = 8
      for (let k = 0; k < steps; k++) {
        const slope = ((k % 2 ? -1 : 1) * 0.059 * steps) / span
        function sample(ex, ez, j) {
          const f = j / steps
          pos.push(x + (ex - x) * f, 0, z + (ez - z) * f)
          edge.push(span * (1 - f))
          meta.push(x, z, seed, delay)
          fold.push(j % 2 ? 0.059 : 0, normalX * slope, normalZ * slope)
        }
        sample(ax, az, k)
        sample(bx, bz, k + 1)
        sample(ax, az, k + 1)
        if (k) {
          sample(ax, az, k)
          sample(bx, bz, k)
          sample(bx, bz, k + 1)
        }
      }
      truss.push(
        ax,
        height(ax, az) - 0.04,
        az,
        bx,
        height(bx, bz) - 0.04,
        bz,
        ax,
        height(ax, az) - 0.04,
        az,
        x,
        height(x, z) - 0.16,
        z,
      )
    }
  }
  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geom.setAttribute('aCell', new T.Float32BufferAttribute(meta, 4))
  geom.setAttribute('aFold', new T.Float32BufferAttribute(fold, 3))
  geom.setAttribute('aDist', new T.Float32BufferAttribute(edge, 1))
  const uniforms = {
    ...opt.uniforms,
    ...skyUniforms,
    uScan: { value: new T.Vector4(0, 0, 0, 0) },
    uFocalPoint: { value: new T.Vector3() },

    uOpen: { value: 1 },
    uFocus: { value: 1 },
    uCloud: { value: maps[1] },
    uSpace: { value: maps[4] },
  }
  const film = new T.Mesh(
    geom,
    new T.ShaderMaterial({ side: T.DoubleSide, uniforms, vertexShader: vert, fragmentShader: frag }),
  )
  const skeleton = new T.BufferGeometry()
  skeleton.setAttribute('position', new T.Float32BufferAttribute(truss, 3))
  const frame = new T.LineSegments(skeleton, new T.LineBasicMaterial({ color: 0x727b8a }))
  const group = new T.Group()
  group.add(film, frame)
  return {
    group,
    uniforms,
    setFacing(front) {
      frame.material.color.setHex(front ? 0x727b8a : 0x374661)
    },
    update(t, seq) {
      frame.scale.setScalar(Math.max(0.001, seq.truss))
      uniforms.uOpen.value = seq.film
      uniforms.uFocus.value = seq.focus
      uniforms.uTime.value = t
      return panels.reduce((n, p) => n + (seq.film >= p.delay + 0.218 ? 1 : 0), 0)
    },
  }
}
