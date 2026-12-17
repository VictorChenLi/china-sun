import * as T from 'three'
import { sunRadius } from './orbit.js'
const V = (...p) => new T.Vector3(...p).normalize()
export const radiance = /*glsl*/ `
uniform sampler2D uDay,uCloud,uCities,uSpec,uSpace;
uniform mat3 uGeo;
uniform vec3 uEarth,uSun,uBeam,uPoint;
uniform float uTime,uR,uEnergy,uCity,uSolarRadius,uFootprint;
const float pi=3.14159265;
float sq(float x){return x*x;}
float sat(float x){return clamp(x,0.,1.);}
float hash(vec2 v){
  vec3 p=fract(vec3(v.xyx)*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
vec2 uv(vec3 d){return vec2(.5+atan(d.x,d.z)/(2.*pi),.5+asin(clamp(d.y,-1.,1.))/pi);}
float stars(vec2 p,float density){
  vec2 cell=floor(p);
  float t=hash(cell);
  vec2 c=fract(p)-.17-.66*vec2(hash(cell+.314),hash(cell+44.));
  float r=dot(c,c);
  float L=pow(sat((t-1.+density)/density),3.);
  // Integrate the small Gaussian core over a pixel during the camera sweep.
  vec2 width=min(fwidth(p),vec2(1.));
  float blur=dot(width,width)*.075;
  float core=1./(1.+520.*blur), halo=1./(1.+62.*blur);
  return L*(core*exp(-r*520.*core)+.16*halo*exp(-r*62.*halo));
}
vec3 galaxy(vec3 d) {
  vec3 axis=normalize(vec3(.48, .83, .29));
  vec3 right=normalize(cross(axis,vec3(0.,0.,1.)));
  vec3 g=vec3(dot(d,right),dot(d,axis),dot(d,cross(right,axis)));
  vec2 a=uv(g);
  a.x=fract(atan(-g.x,-g.z)/(2.*pi)+.5);
  vec3 m=texture2D(uSpace,a,-.32).rgb;
  float f=pow(max(m.r,.0001),1.35);
  vec2 p=uv(d)*vec2(2,1)*149.;
  float st=.86*stars(p,.15)+.63*stars(p*1.9,.19)+.44*stars(p*3.3,.23);
  return vec3(.007,.013,.024) + vec3(.19,.27,.44)*f + m*vec3(.22,.27,.38) + st*vec3(.90,.93,1.);
}

// Integrate the near surface analytically, so the airglow and the solid limb
// share exactly the same tangent, even when zooming into a city.
// Longitude wraps at the antimeridian. Keep the texture footprint local
// there instead of sampling a whole mip level over a one-pixel seam.
vec4 mapSample(sampler2D tex,vec2 st){
  vec2 x=dFdx(st),y=dFdy(st);
  x.x-=round(x.x);y.x-=round(y.x);
  return textureGrad(tex,st,x,y);
}
vec3 earth(vec3 ray, float mu, float off, vec3 haze) {
  float rs=sin(uR);
  vec3 n=normalize(ray*(mu-sqrt(max(0.,rs*rs-1.+mu*mu)))-uEarth);
  vec3 g=uGeo*n;
  float edge=1.-sat(-dot(ray,n));
  vec2 st=uv(g);
  vec3 light=uSun;
  float h=dot(n,light);
  float day=smoothstep(-.13,.35,h);
  float noon=sqrt(sat(h));
  vec3 albedo=mapSample(uDay,st).rgb;
  float water=mapSample(uSpec,st).r;
  vec2 wind=vec2(.013+uTime*.000025,.0);
  vec2 cs=uv(normalize(g-uGeo*ray*.0019/(.25+1.-edge)))+wind;
  float cloud=mapSample(uCloud,cs).r;
  // The reflected Sun is a second, independent source. Cloud shadows
  // within the footprint must point away from the satellite, not the Sun.
  vec3 source=-uBeam;
  float elev=dot(n,source);
  vec2 litUV=uv(normalize(g+uGeo*light*.00135/(.14+abs(h))))+wind;
  vec2 beamUV=uv(normalize(g+uGeo*source*.00135/(.14+abs(elev))))+wind;
  float shadow=mapSample(uCloud,litUV).r;
  float beamShadow=mapSample(uCloud,beamUV).r;
  // A second, finer layer of broken cirrus adds depth to the cloud deck.
  vec2 wisps=cs*vec2(6.,4.)+vec2(.07,.2);
  wisps.y=1.-abs(mod(wisps.y,2.)-1.);
  float fine=mapSample(uCloud,wisps).r;
  cloud=sat(cloud*(.87+fine*.56));
  float a=smoothstep(.049,.89,cloud);
  float night=mapSample(uCities,st).r;
  float dist=length(cross(n-uPoint,uBeam));
  float spread=uFootprint;
  float receives=uEnergy*smoothstep(.0,.14,elev)*(1.-smoothstep(-.06,.0,h));
  float radial=dist/spread;
  // Projected solar disk with a soft penumbra and limb darkening.
  float rad=sqrt(sat(1.-sq(radial)));
  float transmission=exp(-.14/max(.06,elev));
  float spot=(1.-smoothstep(.67,1.21,radial))*receives*(.62+.38*rad);
  float scattering=exp(-sq(radial*.78))*receives;
  float glint=pow(max(0.,dot(reflect(ray,n),light)),24.)*water*(.63+.37*fine);
  vec3 amber=vec3(1.,.61,.32);
  vec3 sky=vec3(.20,.43,.77);
  vec3 soil=albedo*vec3(.76,.82,.95);
  soil=mix(soil,vec3(.009,.069,.153)+.19*soil,water*.97);
  vec3 artificial=mix(soil*(1.-.64*beamShadow),
    vec3(.83,.91,1.)*(.61+.58*cloud+.37*(cloud-beamShadow)),a*.93);
  soil*=1.-shadow*.66;
  vec3 land=mix(soil,vec3(.8,.89,1.)*(.64+.54*cloud+.28*(cloud-shadow)),a*.9);
  vec3 twilight=mix(vec3(.58,.38,.36),vec3(1.),smoothstep(-.04,.19,h));
  vec3 col=land*((.24*day+noon*.86)*twilight+vec3(.073,.128,.207)*(1.-day));
  col+=vec3(.002,.012,.029)*(1.-day);
  col+=mix(amber,vec3(1.),.35)*glint*(1.-a*.8)*.29;
  float heat=smoothstep(.0,1.,night)*(.83+.17*fine);
  vec3 electric=mix(vec3(1.,.41,.115),vec3(1.,.85,.56),pow(heat,3.));
  col+=electric*(pow(heat,1.72)*.95+pow(heat,.78)*.18)*(1.-a*.72)*(1.-day*.95)*(1.-spot*.86);
  // Amber street light leaking through a partially cloudy night sky.
  float diffuse=textureLod(uCities,st,4.7).r;
  col+=electric*diffuse*(.068+.24*a)*(1.-day)*(1.-spot);
  vec3 daylight=mix(vec3(1.,.51,.23),vec3(1.,.951,.86),transmission);
  float oceanFlash=water*(1.-a)*pow(sat(dot(reflect(ray,n),source)),61.);
  col+=daylight*spot*(artificial*1.34+vec3(.067,.122,.174)+.31*oceanFlash)*sqrt(sat(elev));
  vec3 aerial=mix(vec3(.89,.396,.135),vec3(.88,.785,.697),smoothstep(.1,.9,spot));
  col+=aerial*(scattering*(.256+.08*a)+.043*exp(-dist*6.)*receives);
  float path=pow(edge,3.);
  col=mix(col,vec3(.013,.235,.64),path*(.3+.52*day));
  col+=sky*day*(.09+pow(edge,1.8)*.27);
  col+=vec3(.0,.039,.075)*smoothstep(-.32,.0,h);
  return col+haze;
}

vec3 optical(vec3 d, vec3 s, float radius){
  float a=length(d-s);
  float t=a/radius;
  vec3 right=normalize(cross(s,vec3(0,1,0)));
  vec2 p=vec2(dot(d,right),dot(d,cross(right,s)))/radius;
  float angle=atan(p.y,p.x);
  float spikes=pow(abs(cos(angle*4.+.23)),200.)*.74+pow(abs(cos(angle*6.-.15)),320.)*.36;
  float streak=exp(-abs(p.y)*9.)/(1.+.06*abs(p.x));
  vec3 hot=vec3(1.,.56,.21);
  vec3 white=vec3(1.,.94,.79);
  float disk=1.-smoothstep(.85,1.1,t);
  vec3 c=white*(1.75*disk+1.95*exp(-t*.71)+.47*spikes*exp(-t*.14));
  c+=hot*(1.45*exp(-t*.31)+.33*exp(-t*.046)+.31*streak);
  return c;
}

vec3 spaceColor(vec3 ray){
  float mu=dot(ray,uEarth);
  float off=(mu-cos(uR))/sin(uR);
  float a=length(ray-uSun);
  float warm=exp(-a*6.);
  float q=mix(1.,.54,uCity);
  vec3 blue=mix(vec3(.015,.32,.86),vec3(.92,.41,.15),pow(warm,.62));
  vec3 band=mix(vec3(.41,.84,1.),vec3(1.,.83,.51),pow(warm,.55));
  float lit=.36+.64*smoothstep(-.22,.21,dot(normalize(ray*mu-uEarth),uSun));
  // In Earth radii, so the limb stays thin as the planet fills the frame.
  float impact=length(cross(ray,uEarth))/sin(uR);
  off=(mu>0. ? 1.-impact : -1.)*.53;
  vec3 haze=blue*(.58*exp(-abs(off)*104.)+.19*exp(-abs(off)*29.))*lit;
  haze+=band*(.88*exp(-abs(off)*385.)+.33*exp(-abs(off)*150.))*lit;
  haze+=vec3(1.,.46,.13)*warm*exp(-abs(off)*68.)*.63;
  float airglow=exp(-sq((impact-1.013)*154.))*step(0.,mu);
  haze+=vec3(.018,.091,.072)*airglow*(1.-lit);
  vec3 col;
  if(off>0.) col=earth(ray,mu,off,haze);
  else col=galaxy(ray)+haze;
  float clearance=acos(clamp(dot(uEarth,uSun),-1.,1.))-uR;
  if(a<1.5) col+=optical(ray,uSun,uSolarRadius)*q*smoothstep(-uSolarRadius,uSolarRadius,clearance);
  return col;
}
`
const shader =
  radiance +
  /*glsl*/ `
varying vec3 vRay;
void main(){
  vec3 col=spaceColor(normalize(vRay));
  float noise=hash(gl_FragCoord.xy)-.5;
  gl_FragColor=vec4(col+noise*.011,1.);
}
`

export async function loadMaps(maxSize, onProgress) {
  const urls = [
    '8k_earth_daymap',
    '8k_earth_clouds',
    'lights',
    'earth_specular_2048',
    '8k_stars_milky_way',
  ]
  let done = 0
  // Decode monochrome maps as single-channel data for efficient VRAM use.
  const decode = async (name, i) => {
    const path = 'textures/' + name + '.jpg'
    const img = new Image()
    img.src = window.__sunAssets?.[name] ?? import.meta.env.BASE_URL + path
    await img.decode()
    const maxW = Math.min(maxSize, [8192, 8192, 16384, 2048, 4096][i])
    const w = Math.min(img.width, maxW),
      h = w / 2
    let tex
    if (i === 1 || i === 2 || i === 3) {
      const c = document.createElement('canvas')
      c.width = w
      c.height = 256
      const ctx = c.getContext('2d', { willReadFrequently: true })
      const bytes = new Uint8Array(w * h)
      for (let y = 0; y < h; y += 256) {
        const rows = Math.min(256, h - y)
        ctx.drawImage(img, 0, -y, w, h)
        const raw = ctx.getImageData(0, 0, w, rows).data
        for (let row = 0; row < rows; row++) {
          const offset = (h - y - row - 1) * w
          for (let x = 0, j = row * w * 4; x < w; x++, j += 4) bytes[offset + x] = raw[j]
        }
      }
      tex = new T.DataTexture(bytes, w, h, T.RedFormat)
      tex.generateMipmaps = true
      tex.magFilter = T.LinearFilter
    } else if (img.width > w) {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      c.getContext('2d').drawImage(img, 0, 0, w, h)
      tex = new T.CanvasTexture(c)
    } else tex = new T.Texture(img)
    tex.wrapS = T.RepeatWrapping
    tex.minFilter = T.LinearMipmapLinearFilter
    tex.needsUpdate = true
    onProgress(++done / urls.length)
    return tex
  }
  return Promise.all(urls.map(decode))
}

export function sky(maps) {
  const [day, clouds, lights, spec, space] = maps
  const uniforms = {
    uGeo: { value: new T.Matrix3() },
    uTime: { value: 0 },
    uEarth: { value: V(0, 0, -1) },
    uSun: { value: V(0, 1, 0) },
    uPoint: { value: V(0, 0, 1) },
    uBeam: { value: V(0, 1, 0) },
    uR: { value: 0.15 },
    uSolarRadius: { value: sunRadius },
    uEnergy: { value: 0 },
    uFootprint: { value: 0.03 },
    uCity: { value: 0 },
    uDay: { value: day },
    uCloud: { value: clouds },
    uCities: { value: lights },
    uSpec: { value: spec },
    uSpace: { value: space },
  }
  const mesh = new T.Mesh(
    new T.SphereGeometry(1, 32, 18),
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      depthTest: false,
      depthWrite: false,
      vertexShader: `varying vec3 vRay;
    void main(){
      vRay=position;
      gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
      gl_Position.z=gl_Position.w;
    }`,
      fragmentShader: shader,
    }),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = -999
  return { mesh, uniforms }
}
