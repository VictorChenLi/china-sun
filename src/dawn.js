import * as T from 'three'

// Metres in a local east / up / south frame. This is an imagined vantage
// over the Beijing CBD, with buildings grouped for the camera.
const Y = new T.Vector3(0, 1, 0)
const noise = /* glsl */ `
  float hash(vec2 v){
    vec3 p = fract(v.xyx * vec3(.1031,.1030,.0973));
    p += dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float valueNoise(vec2 v) {
    vec2 p=floor(v), s=fract(v);
    s=s*s*(3.-2.*s);
    return mix(mix(hash(p),hash(p+vec2(1,0)),s.x),
               mix(hash(p+vec2(0,1)),hash(p+vec2(1)),s.x),s.y);
  }
  float sq(float x){return x*x;}
  uniform vec3 source;
  uniform float exposureK, phase;
  // The same expanding sky is visible directly and in the curtain walls.
  float dawnRadius(){
    return .005+.71*exposureK+.29*smoothstep(.17,.94,phase);
  }
  float ringDistance(float a){
    float radius=dawnRadius();
    return (a-radius)/(.018+.247*radius);
  }
  vec3 air(vec3 ray) {
    float glare=pow(max(0.,dot(ray,source)),3.);
    vec3 dusk=vec3(.111,.147,.248)+vec3(.16,.053,.011)*glare;
    vec3 dawn=vec3(.443,.599,.792)+vec3(.486,.226,.062)*glare;
    return mix(dusk,dawn,exposureK);
  }
`

function sky(uniforms) {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
      varying vec3 v;
      void main(){
        gl_Position=vec4(position.xy,0.,1.);
        v=(inverse(projectionMatrix)*gl_Position).xyz*mat3(viewMatrix);
      }`,
      fragmentShader:
        noise +
        /* glsl */ `
      varying vec3 v;
      uniform sampler2D cloud, stars;
      float ridge(vec2 direction,float layer){
        vec2 a=direction*4.97+vec2(layer*2.4,layer*27.);
        return valueNoise(a)*.54 + .235*valueNoise(a*2.3) + .12*valueNoise(a*5.7)
          + .072*valueNoise(a*14.) + .029*valueNoise(a*39.)+.012*valueNoise(a*86.);
      }
      void main() {
        vec3 d=normalize(v);
        float az=atan(d.x,-d.z), h=max(0.,d.y);
        float dist=length(d-source);
        float a=2.*asin(min(1.,dist*.5));
        vec2 uv=vec2(.5+az*.159155,.49+asin(h)*.31831);
        vec3 night=vec3(.012,.026,.068)+vec3(.066,.082,.129)*exp(-h*4.9);
        night+=texture2D(stars,uv+vec2(.173,-.19)).rgb*.69*smoothstep(.06,.45,h);

        // The chromatic front propagates on a spherical cap. Its centre
        // stays on the reflected ray while the observation camera moves.
        float k=exposureK;
        float edge=ringDistance(a);
        // High thin streaks of cloud scatter the curved advancing edge.
        // Sample direction rather than screen position to keep them stationary.
        vec2 high=d.xz/(h+.19);
        float vapor=texture2D(cloud,vec2(.53,.59)+high*.064+vec2(phase*.004,0.)).r;
        float bands=valueNoise(high*vec2(7.,21.)+vapor*.47);
        edge+=(.13*(vapor-.46)+.065*(bands-.5))*smoothstep(.035,.3,k);
        float sunward=exp(-2.4*a);
        float activated=smoothstep(0.,.094,k);
        vec3 blue=mix(vec3(.505,.743,.929),vec3(.083,.389,.772),smoothstep(.04,.83,h));
        blue+=sunward*vec3(.285,.228,.145);
        vec3 ring=mix(blue,vec3(.697,.864,.932),smoothstep(-1.72,-.38,edge));
        ring=mix(ring,vec3(1.,.872,.581),smoothstep(-.57,.054,edge));
        ring=mix(ring,vec3(1.,.464,.274),smoothstep(-.08,.49,edge));
        ring=mix(ring,vec3(.508,.194,.371),smoothstep(.33,.99,edge));
        ring=mix(ring,vec3(.171,.121,.308),smoothstep(.85,1.5,edge));
        float lit=activated*(1.-smoothstep(1.,2.1,edge));
        vec3 col=mix(night,ring,lit);
        // Thin high clouds. A plane projection compresses them into
        // narrow bands near the skyline, with a finer independent layer.
        vec2 q=d.xz/(h+.079);
        vec2 cirrus=vec2(.41,.64)+vec2(q.x*.031,q.y*.024)+vec2(.002,0.)*phase;
        float c=texture2D(cloud,cirrus).r;
        float b=texture2D(cloud,cirrus*3.91-vec2(.78,1.80)).r;
        float detail=valueNoise(q*vec2(29,67));
        float mist=smoothstep(.26,.96,c*.72+b*.37+.1*detail+.11*vapor);
        float amber=lit*exp(-sq(edge*.94));
        col*=1.-.114*amber*(.36+.64*bands);
        col+=vec3(1.,.71,.39)*amber*pow(vapor,.72)*(.26+.081*bands);
        col+=vec3(.25,.15,.08)*lit*vapor*.31;
        vec3 cloudLit=mix(vec3(1.,.678,.49),vec3(.98,.963,.902),1.-smoothstep(-.87,.52,edge));
        col=mix(col,mix(vec3(.132,.137,.204),cloudLit,lit),mist*(.14+.41*lit)*(1.-.43*h));
        vec3 haze=air(d);
        col=mix(col,haze,.74*exp(-h*7.8));
        col+=vec3(1.,.438,.14)*exp(-h*31.)*.181*(1.-.52*k);

        // Small mirror image with diffraction and broad atmospheric aureole.
        vec3 right=normalize(cross(source,vec3(0,1,0)));
        vec2 local=vec2(dot(d,right),dot(d,cross(right,source)));
        float angle=atan(local.y,local.x);
        float spikes=pow(abs(cos(5.*angle+.19)),105.)+.3*pow(abs(cos(8.*angle)),166.);
        float flux=.023+.977*sqrt(k);
        float bloom=1.54*exp(-dist*88.)+.68*exp(-dist*21.)+.159*exp(-dist*5.);
        float disc=1.-smoothstep(.001,.0029,dist);
        col+=vec3(1.,.923,.792)*(disc+flux*(bloom+.59*spikes*exp(-dist*17.)));
        col+=vec3(.91,.766,.635)*flux*.184*exp(-abs(local.y)*459.-dist*6.);

        if(d.y<.135){
          for(int i=0;i<4;i++){
            float n=float(i);
            float line=ridge(normalize(d.xz),n)*(.102-.009*n)+.018-.016*n;
            float bank=line-d.y;
            vec3 rock=mix(vec3(.061,.082,.162),vec3(.232,.347,.537),k);
            rock=mix(rock,haze,.648-.154*n+.42*smoothstep(.0,.08,bank));
            col=mix(col,rock,smoothstep(-.0012,.0012,bank));
          }
          vec3 horizon=vec3(.104,.04,.012)*(1.-k)+vec3(.158,.062,.011)*k;
          col=mix(haze,col,smoothstep(-.014,.049,d.y));
          col+=horizon*exp(-abs(d.y-.015)*24.);
          // At grazing angles the distant city and the foot of the
          // mountains disappear into the very same atmospheric colour.
          col=mix(col,haze,smoothstep(0.,cameraPosition.y/13000.,-d.y));
        }
        col+=(hash(gl_FragCoord.xy)-.5)*.01;
        gl_FragColor=vec4(col,1.);
      }`,
    }),
  )
  mesh.renderOrder = -100
  mesh.frustumCulled = false
  return mesh
}

// One draw for all facades. Each strip carries its own undistorted
// horizontal distance and floor height, even on the tapering towers.
const motion = /* glsl */ `
  uniform float phase;
  float drive(float x){
    float lane=floor((abs(x)-3.4)/3.8);
    return -sign(x)*(15.4-1.62*lane)*phase*12.;
  }
`
const cityVertex =
  motion +
  /* glsl */ `
  attribute vec3 style;
  varying vec3 world, design, local;
  varying vec2 coords;
  void main() {
    local=position;
    if(style.y>=8.)local.z+=drive(position.x);
    world=(modelMatrix*vec4(local,1.)).xyz;
    design=style;
    coords=uv;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }
`
const cityFragment =
  noise +
  /* glsl */ `
  varying vec3 world, design, local;
  varying vec2 coords;
  uniform sampler2D roofs;
  // The blocks rotate with the azimuth, leaving the horizontal part
  // of the incoming light along local -Z. Trace the skyline ahead.
  float skyAccess(vec3 p){
    float slope=source.y/max(.05,length(source.xz));
    float shadow=0.;
    float stepZ=6.;
    for(int i=0;i<9;i++){
      vec2 uv=(p.xz-vec2(0.,stepZ))/3072.+vec2(.5,.61);
      float blocker=texture2D(roofs,uv).r*545.;
      float above=blocker-p.y-stepZ*slope;
      shadow=max(shadow,smoothstep(.9,4.+.091*stepZ,above));
      stepZ=stepZ*1.539+3.4;
    }
    return 1.-shadow*(1.-smoothstep(992.,1333.,length(p.xz)));
  }
  float band(float x, float r, float aa){
    return 1.-smoothstep(r-aa,r+aa,abs(x));
  }
  vec3 avenue(vec2 uv){
    vec2 q=abs(uv);
    vec3 gold=vec3(1.,.56,.205);
    float w=max(.05,fwidth(uv.x));
    float crossRoad=uv.y<76.?abs(mod(uv.y+70.,159.)-79.5):abs(mod(uv.y,157.)-78.5);
    // Side streets occupy the gaps between blocks. Their incandescent
    // edges form a legible secondary grid on the approach from above.
    float spacing=uv.y<76.?124.:129.;
    float centre=uv.y<76.?87.:86.;
    float laneDist=abs(mod(q.x-centre,spacing)-spacing*.5);
    float branch=laneDist*3.44+100.*(1.-smoothstep(96.,126.,q.x));
    float mainRoad=min(q.x,branch);
    float road=min(mainRoad,2.3*crossRoad);
    vec3 col=vec3(.028,.041,.063)+exposureK*vec3(.184,.196,.211);
    col*=.75+.36*valueNoise(uv*.18);
    col+=gold*.123*exp(-abs(road-24.)*.16);
    // Secondary traffic becomes streaks beyond the resolved car models.
    vec2 v=vec2(mainRoad,uv.y);
    if(2.3*crossRoad<mainRoad) v=vec2(crossRoad*2.3,uv.x);
    w=min(6.,max(w,.51*fwidth(v.x)));
    float lamp=abs(mod(v.y,25.)-12.5);
    float strip=band(v.x-24.,1.6,w);
    col+=gold*(.43*strip+.13*exp(-.04*v.x))*(.16+1.3*exp(-.23*lamp));
    float lane=floor(v.x/4.);
    float yaw=sign(uv.x);
    float cell=(v.y+phase*(98.+lane*8.)*yaw)/18.+hash(vec2(lane,yaw));
    float l=fract(cell);
    float car=band(fract(v.x/4.)-.5,.265,.13+w*.23)*(1.-smoothstep(.0,.144,l));
    float flow=step(.31,hash(vec2(floor(cell),lane+11.*yaw)));
    vec3 beam=mix(vec3(1.,.923,.743),vec3(1.,.165,.031),step(0.,yaw));
    col+=beam*(1.-smoothstep(20.,23.,v.x))*flow*(1.89*car+.182*exp(-4.*l));
    if(q.x<32.){
      float k=exposureK;
      float edge=band(q.x-18.7,.19,w)+band(q.x-3.45,.17,w);
      float lines=band(mod(q.x-3.4+1.9,3.8)-1.9,.119,w)*band(q.x-11.,6.,w);
      float cycle=mod(uv.y,36.)-18.;
      float pool=exp(-sq((q.x-17.)*.097)-sq(cycle*.071));
      vec3 roadCol=mix(vec3(.065,.07,.096),vec3(.28,.295,.321),k)*(.79+.26*valueNoise(uv*.21));
      roadCol+=gold*(.312-.147*k)*pool;
      roadCol+=vec3(.228,.192,.132)*(edge+lines*step(4.7,mod(uv.y,9.)));
      float median=band(q.x,3.,w);
      float walk=smoothstep(18.8,20.,q.x);
      roadCol=mix(roadCol,vec3(.031,.077,.084)+k*vec3(.088,.166,.108),max(walk,median));
      roadCol+=gold*.28*exp(-abs(q.x-20.)*.46)*(.27+.7*pool);
      roadCol=mix(roadCol,roadCol*.83+.085,smoothstep(0.,.62,1.-abs(crossRoad-11.)*.36)*step(.4,fract(q.x*.62)));
      float nearRoad=(1.-smoothstep(20.,31.,q.x))*(1.-smoothstep(1030.,1340.,q.y));
      col=mix(col,roadCol,nearRoad);
    }
    col*=1.-.28*exposureK;
    return col;
  }
  void main(){
    vec3 view=world-cameraPosition;
    float dist=length(view);
    vec3 d=view/dist;
    float heightMist=smoothstep(165.,2540.,cameraPosition.y);
    float k=exposureK;
    float mistDepth=exp(-max(0.,world.y)/126.);
    float fog=1.-exp(-dist*(.000202+.000047*k+.00031*mistDepth)-.77*heightMist);
    float seed=design.x, kind=design.y;
    vec3 n=normalize(cross(dFdx(world),dFdy(world)));
    float access=k>.0001?skyAccess(local):1.;
    float sun=max(0.,dot(n,source))*access;
    vec3 cold=vec3(.543,.773,1.);
    vec3 warm=vec3(1.,.689,.311);
    vec3 col;
    if(kind<-.5){
      col=avenue(local.xz);
      col*=1.-.54*k*(1.-access);
      col+=vec3(.199,.151,.096)*k*sun;
    }else if(kind>7.5){
      float paint=hash(vec2(seed,17.));
      vec3 enamel=mix(vec3(.089,.126,.163),vec3(.841,.833,.798),smoothstep(.27,.89,paint));
      if(paint<.17)enamel=vec3(.717,.192,.095);
      if(kind>8.5 && n.y<.74)enamel=vec3(.046,.104,.169);
      col=enamel*(.34+.279*n.y+.51*k*sun)+warm*.109;
    }else if(kind>4.5){
      if(kind<5.5){
        col=mix(vec3(.058,.081,.091),vec3(.272,.271,.255),k)*(.86+sun*.37);
      }else{
        float leaf=.56+.72*valueNoise(local.xz*2.+world.y);
        col=mix(vec3(.041,.086,.082),vec3(.128,.257,.172),k)*leaf;
        col+=warm*(.17+.27*k)*sun*leaf;
      }
    }else{
      float face=dot(n,normalize(vec3(-.4,.89,.18)));
      float tint=hash(vec2(seed,2.3));
      float materialType=hash(vec2(seed,18.));
      float skyLight=.714+.297*face;
      vec3 daylight=mix(vec3(.115,.222,.341),vec3(.489,.461,.417),tint);
      vec3 night=mix(vec3(.019,.038,.074),vec3(.089,.084,.105),tint);
      float height=smoothstep(0.,190.,world.y);
      col=skyLight*mix(night,daylight,k)*(.59+.51*height);
      col+=k*sun*vec3(.615,.426,.226);
      col*=1.-.26*k*(1.-access);
      col+=warm*exp(-abs(world.y-8.)*.047)*.123*(1.-.68*k);
      if(n.y<.91&&kind>.5) {
        bool office=kind>1.5||materialType>.57;
        bool ribbon=kind<2.5&&materialType>.78;
        vec2 pitch=vec2(1.68+1.21*tint,3.34+.72*tint);
        if(kind>2.5)pitch=vec2(1.67,4.08);
        vec2 a=coords/pitch;
        vec2 pix=max(vec2(.012),fwidth(a));
        vec2 cell=floor(a);
        vec2 s=fract(a)-.5;
        vec2 room=vec2(floor(a.x*(office?.26:.68)),cell.y)+seed;
        float lamp=hash(room);
        float floorLight=hash(vec2(seed,cell.y));
        float lit=smoothstep(.45,.72,floorLight*.27+lamp*.51+hash(vec2(seed,.61))*.22);
        float blinds=hash(cell+seed);
        float flicker=.31+.69*blinds;
        float windowX=band(s.x,office?.439:.316,.50*pix.x);
        float windowY=band(s.y,office?.338:.226,.54*pix.y);
        if(ribbon)windowX=.95;
        if(!office)windowX*=.62+.38*step(1.,mod(cell.x,4.));
        float pane=windowX*windowY;
        vec3 lampCol=mix(warm,cold,smoothstep(.24,.84,.38*hash(room*.43)+.62*tint));
        lampCol=mix(lampCol,vec3(1.,.474,.192),.25*(1.-tint));
        vec3 light=lampCol*flicker*lit*(1.-.931*k)*(.76+.55*floorLight);
        vec3 reflected=reflect(d,n);
        float reflection=pow(max(0.,dot(reflected,source)),51.);
        float glare=abs(dot(n,d));
        float grazing=sq(1.-glare);
        float rowShine=.55+.45*hash(vec2(seed,cell.x));
        float sky=smoothstep(-.24,.41,reflected.y);
        vec3 glass=mix(vec3(.056,.117,.207),vec3(.321,.562,.781),sky);
        float edge=ringDistance(acos(clamp(dot(reflected,source),-1.,1.)));
        float bandLight=exp(-sq(edge*.94)) * smoothstep(-.06,.24,reflected.y);
        glass+=vec3(.963,.483,.178)*grazing*.379;
        glass+=vec3(.72,.35,.083)*bandLight;
        float skyBounce=smoothstep(.05,.55,reflected.y)*height;
        glass+=skyBounce*vec3(.062,.082,.094);
        glass*=.79+.12*blinds+.18*rowShine;
        col=mix(col,col*.38+glass*(.095+.87*k),pane*(office?.81:.62));
        col+=vec3(1.,.853,.663)*reflection*k*.96*access;
        // Catch the warm leading edge on upper floors before the road.
        float topLight=height*height*exp(-sq((k-.53)*3.4));
        col+=vec3(.271,.125,.038)*topLight*(.26+.74*abs(n.x))*(.38+.62*pane);
        col+=vec3(.081,.058,.035)*k*height*(.45+.55*sky);
        float blur=smoothstep(.68,2.45,max(pix.x,pix.y));
        col+=mix(light*(pane+.131),lampCol*.117*(1.-.91*k),blur);
        if(ribbon)col+=cold*band(s.y-.33,.045,.43*pix.y)*.157;
        if(kind<1.5 && materialType<.339){
          float soffit=band(mod(coords.x,9.8)-4.9,.429,.64*pix.x);
          col*=1.-.31*soffit;
          col+=vec3(.15,.147,.124)*soffit*k*sky;
        }
        if(kind>1.5){
          vec3 trim=mix(cold,warm,smoothstep(.44,.91,tint));
          float seam=band(mod(coords.x,10.)-5.,.193,.5*pix.x*pitch.x);
          float rim=band(design.z,1.24,pix.y*2.);
          col+=trim*(.253*seam+.79*rim)*(.92-.776*k);
        }
        if(kind>2.5 && kind<3.5){
          // The flared crown and continuous vertical mullions.
          float crown=1.-smoothstep(4.,29.,design.z);
          col+=mix(cold,vec3(1.,.726,.356),crown)*(.081+.61*crown)*(.89-.579*k);
          col+=vec3(.284,.443,.611)*band(mod(coords.x,4.)-2.,.121,.9*pix.x);
        }
        if(kind>3.5){
          // Interlaced diagonal steel bracing of the two leaning towers.
          vec2 beam=(coords.xx+vec2(1.,-1.)*coords.yy*.749)/14.;
          vec2 width=fwidth(beam);
          float f=max(band(fract(beam.x)-.5,.027,.51*width.x),band(fract(beam.y)-.5,.027,.51*width.y));
          col=mix(col,mix(vec3(.224,.345,.492),vec3(.639,.715,.79),k),f*.95);
        }
      }
      if(n.y>.91){
        float slab=valueNoise(local.xz*.349);
        float grout=band(mod(local.z,6.)-3.,.11,max(.1,fwidth(local.z)*.6));
        col*=.684+.222*slab-.113*grout;
        col+=vec3(.026,.037,.059);
      }
    }
    // An elevated view sees through a layer of city haze before it
    // reaches the street grid. Fade the outer blocks before their bounds.
    vec3 haze=air(d);
    float plume=valueNoise(world.xz*.0012+phase*.063);
    float glow=mistDepth*(.41+.59*plume);
    haze+=glow*vec3(.204,.069,.012);
    fog+=.173*glow*(1.-fog)*smoothstep(0.,333.,dist);
    if(heightMist>.001) {
      vec2 footprint=mix(cameraPosition.xz,world.xz,.58)*.0014;
      float drift=valueNoise(footprint+phase*.085);
      haze+=heightMist*vec3(.094,.085,.078)*drift;
    }
    float outskirts=max(abs(local.x),max(local.z,-local.z*.69));
    float limit=smoothstep(2220.,3350.,outskirts);
    vec3 horizon=mix(vec3(.104,.04,.012),vec3(.158,.062,.011),k);
    col=mix(mix(col,haze,fog),air(d)+horizon*exp(-abs(d.y-.015)*24.),limit);
    col+=.012*(hash(gl_FragCoord.xy)-.5);
    gl_FragColor=vec4(col,1.);
  }
`
function city(uniforms) {
  const group = new T.Group()
  const size = 1024
  const roofs = new Uint8Array(size * size)
  const heightMap = new T.DataTexture(roofs, size, size, T.RedFormat)
  heightMap.minFilter = heightMap.magFilter = T.LinearFilter
  heightMap.needsUpdate = true
  uniforms.roofs = { value: heightMap }
  const vertices = [],
    styles = [],
    uv = [],
    index = [],
    beacons = [],
    street = [],
    lights = []
  let seed = 7927
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  function level(x, y, z, w, d, r = 0, angle = 0) {
    const u = w * 0.5,
      v = d * 0.5
    const shape = r
      ? [
          [-u + r, v],
          [u - r, v],
          [u, v - r],
          [u, -v + r],
          [u - r, -v],
          [-u + r, -v],
          [-u, -v + r],
          [-u, v - r],
        ]
      : [
          [-u, v],
          [u, v],
          [u, -v],
          [-u, -v],
        ]
    const c = Math.cos(angle),
      s = Math.sin(angle)
    return shape.map(([a, b]) => [x + c * a - s * b, y, z + s * a + c * b])
  }
  function stack(rows, kind = 1, base = rand() * 111) {
    const top = rows[rows.length - 1]
    if (kind >= 0 && kind <= 4) {
      const x = top.map((p) => p[0] / 3 + size * 0.5)
      const y = top.map((p) => p[2] / 3 + size * 0.61)
      const value = Math.round((255 * top[0][1]) / 545)
      const x0 = Math.max(0, Math.floor(Math.min(...x))),
        x1 = Math.min(size, Math.ceil(Math.max(...x)))
      const y0 = Math.max(0, Math.floor(Math.min(...y))),
        y1 = Math.min(size, Math.ceil(Math.max(...y)))
      for (let j = y0; j < y1; j++)
        for (let i = x0; i < x1; i++) {
          const pixel = j * size + i
          roofs[pixel] = Math.max(roofs[pixel], value)
        }
    }
    function vertex(pt, x, style) {
      vertices.push(...pt)
      styles.push(base, style, top[0][1] - pt[1])
      uv.push(x, pt[1])
    }
    const n = top.length
    const span = rows[0].map(([x, y, z], i) => {
      const b = rows[0][(i + 1) % n]
      return Math.hypot(x - b[0], z - b[2])
    })
    for (let j = 1; j < rows.length; j++) {
      const a = rows[j - 1],
        b = rows[j]
      for (let i = 0; i < n; i++) {
        const k = (i + 1) % n,
          ix = vertices.length / 3
        vertex(a[i], 0, kind)
        vertex(a[k], span[i], kind)
        vertex(b[k], span[i], kind)
        vertex(b[i], 0, kind)
        index.push(ix, ix + 1, ix + 2, ix, ix + 2, ix + 3)
      }
    }
    function cap(row, flip) {
      const start = vertices.length / 3
      for (const pt of row) vertex(pt, 0, kind > 4.5 ? kind : Math.min(0, kind))
      for (let i = 1; i < n - 1; i++) index.push(start, start + i + flip, start + i + 1 - flip)
    }
    cap(top, 0)
    if (rows[0][0][1] > 0) cap(rows[0], 1)
  }
  function box(x, z, w, d, a, b, k = 1, base) {
    stack([level(x, a, z, w, d), level(x, b, z, w, d)], k, base)
  }
  function tower(x, z, w, d, h, k = 1, bevel = 0) {
    const distance = Math.hypot(x, z)
    const form = rand(),
      base = rand() * 111
    const r = bevel || (form < 0.22 && distance < 2080 ? Math.min(w, d) * (0.13 + 0.19 * rand()) : 0)
    const layer = (height, scale = 1, shift = 0) =>
      level(x + shift, height, z, w * scale, d * scale, r * scale)
    let width = 1,
      offset = 0
    if (distance < 1750 && h > 37 && form > 0.61) {
      const waist = h * (0.18 + 0.34 * rand())
      stack([layer(0.1), layer(waist)], k, base)
      width = 0.619 + 0.229 * rand()
      offset = (rand() - 0.5) * w * (1 - width) * 0.89
      const rows = [layer(waist, width, offset)]
      if (form > 0.83 && h > 97) {
        rows.push(layer(h * 0.86, width, offset))
        width *= 0.753
      }
      rows.push(layer(h, width, offset))
      stack(rows, k, base + 0.41)
    } else {
      width = form < 0.127 ? 0.732 + 0.21 * rand() : 1
      stack([layer(0.1), layer(h, width)], k, base)
    }
    if (distance > 1740) return
    w *= width
    d *= width
    x += offset
    const height = h + 1.9 + rand() * 4.2
    if (form > 0.17) box(x, z, w * (0.21 + 0.33 * rand()), d * (0.29 + 0.19 * rand()), h, height, 0)
    if (h > 90) beacons.push(x, form > 0.17 ? height + 0.5 : h + 0.5, z)
    if (distance > 852) return
    // Low parapets, chiller banks and access housings at the roofline.
    for (const side of [-1, 1]) {
      const span = r ? w * 0.53 : w
      box(x, z + side * (d * 0.5 - 0.57), span, 0.69, h, h + 1.08, 0)
      box(x + side * (w * 0.5 - 0.57), z, 0.69, r ? d * 0.5 : d, h, h + 1.08, 0)
    }
    const count = 2 + Math.floor(rand() * 4)
    for (let i = 0; i < count; i++) {
      const cx = x + (i / count - 0.4) * w * 0.63,
        cz = z + d * 0.338
      box(cx, cz, 3.63, 3.25, h, h + 1.87, 0)
      box(cx, cz, 2.65, 2.33, h + 1.87, h + 2.27, 5)
    }
    if (form > 0.37) {
      box(x, z, 0.59, 0.59, height, height + 11, 5)
      box(x, z, 4.4, 0.41, height + 8, height + 8.47, 5)
    }
  }
  // Small tiles prevent long ground triangles spanning the near plane.
  const groundSeed = rand() * 111
  for (let x = -7750; x < 8000; x += 500)
    for (let z = -7750; z < 8000; z += 500) {
      const size = Math.abs(x) < 1300 && Math.abs(z) < 1800 ? 100 : 500
      for (let i = size / 2 - 250; i < 250; i += size)
        for (let j = size / 2 - 250; j < 250; j += size)
          stack([level(x + i, 0, z + j, size, size)], -1, groundSeed)
    }
  // Slender, concave section of China Zun. The crown flares wider
  // than the narrow waist, with illuminated chamfered corners.
  const profile = []
  for (let i = 0; i <= 26; i++) {
    const t = i / 26
    const width = 59 + 29 * Math.pow(Math.abs(t - 0.584) / 0.584, 2.4) + 8 * Math.pow(t, 16)
    profile.push(level(334, t * 528, -578, width, width, width * 0.161, 0.126))
  }
  stack(profile, 3, 91)
  for (const j of [0, 1, 4, 5]) beacons.push(...profile[26][j])
  // Folded loop of the CCTV headquarters.
  box(-248, -403, 203, 140, 0, 39, 2)
  stack([level(-322, 30, -381, 59, 68), level(-294, 227, -414, 59, 68)], 4)
  stack([level(-182, 30, -434, 49, 66), level(-195, 195, -397, 49, 66)], 4)
  stack(
    [
      level(-246, 173, -396, 138, 68),
      level(-246, 225, -396, 138, 68).map(([x, y, z]) => [x, y - (x + 315) * 0.18, z]),
    ],
    4,
  )
  beacons.push(-302, 228, -388, -196, 209, -375)
  tower(-443, -514, 68, 59, 298, 2, 9)
  tower(-499, -450, 63, 63, 237, 1, 5)
  tower(-210, -811, 66, 58, 198, 2, 7)
  tower(-304, -850, 56, 63, 249, 1)
  tower(268, -881, 77, 63, 309, 2, 8)
  tower(447, -756, 69, 81, 245, 2)
  tower(407, -385, 70, 64, 271, 1, 6)
  tower(240, -411, 47, 57, 144, 2)
  tower(197, -566, 51, 51, 157, 2, 7)
  tower(122, -904, 49, 65, 199, 1)
  // Keep the main avenue and sightlines open, layering successively
  // smaller blocks on each side. Secondary streets run across the frame.
  for (const sign of [-1, 1]) {
    for (let row = 0; row < 32; row++) {
      const z = -70 - row * 159
      for (let j = 0; j < 28; j++) {
        const x = sign * (87 + j * 124)
        if (z > -957 && Math.abs(x) > 142 && Math.abs(x) < 545 && z < -267) continue
        const far = Math.hypot(z, x) > 2000
        const h = 22 + rand() * 51
        for (let i = 0; i < (far ? 1 : 2); i++) {
          const deep = z + (far ? 0 : (i - 0.5) * 69)
          const high = rand() < 0.143 && deep < -1000
          const width = 34 + rand() * 61
          const height = high ? 89 + rand() * 164 : h * (0.51 + rand() * 0.63)
          tower(
            x + rand() * 14 - 7,
            deep,
            width,
            far ? 71 + rand() * 37 : 37 + rand() * 26,
            height,
            high ? 2 : 1,
          )
        }
      }
    }
    for (let row = 1; row < 8; row++)
      for (let j = 0; j < 18; j++) {
        tower(sign * (86 + j * 129), row * 157, 53 + rand() * 36, 69 + rand() * 37, 28 + rand() * 77)
      }
  }
  // The initial descent faces the other way along the avenue. Finish
  // that half of the skyline with low-detail, single-volume buildings.
  for (const sign of [-1, 1]) {
    for (let row = 1; row <= 22; row++) {
      for (let j = row < 8 ? 18 : 0; j < 27; j++) {
        box(sign * (86 + j * 129), row * 157, 60 + rand() * 39, 76 + rand() * 55, 0, 28 + rand() * 89)
      }
    }
  }
  function lamp(x, y, z, type) {
    street.push(x, y, z)
    lights.push(type)
  }
  // With right-hand traffic the right carriageway runs towards -Z.
  // Each lane is a translated stream, so even scrubbing never causes
  // rear-end collisions or a mismatch between the lamps and the car body.
  for (const side of [-1, 1]) {
    for (let lane = 0; lane < 4; lane++) {
      const x = side * (5.3 + 3.8 * lane)
      for (let z = -1560 + rand() * 20; z < 980; z += 16 + rand() * 36) {
        const paint = rand() * 91
        const bus = lane === 3 && rand() < 0.128
        const length = bus ? 10.44 : 4.07 + rand() * 0.99
        const width = bus ? 2.43 : 1.86
        const height = bus ? 3.13 : 1.44 + rand() * 0.26
        box(x, z, width, length, 0.16, 0.94, 8, paint)
        stack(
          [
            level(x, 0.94, z, width * 0.95, length * (bus ? 0.98 : 0.72)),
            level(
              x,
              height,
              z + side * 0.22,
              width * (bus ? 0.93 : 0.81),
              length * (bus ? 0.94 : 0.413),
            ),
          ],
          9,
          paint,
        )
        for (const dir of [-1, 1]) {
          lamp(x + dir * width * 0.32, 0.75, z - side * (length * 0.5 + 0.089), 1)
          lamp(x + dir * width * 0.32, 0.74, z + side * (length * 0.5 + 0.08), 2)
        }
      }
    }
    for (let z = -1242; z <= 1030; z += 36) {
      box(side * 20.5, z, 0.21, 0.21, 0, 9.92, 5)
      box(side * 19.35, z, 2.5, 0.24, 9.82, 10.07, 5)
      lamp(side * 18.17, 9.69, z, 0)
    }
    for (let z = -1290; z < 987; z += 8.6 + rand() * 4) {
      const junction =
        z < 76 ? Math.abs(((z + 79.5 - 9.5 + 1590) % 159) - 79.5) : Math.abs((z % 157) - 78.5)
      if (junction < 14) continue
      const x = side * (25 + rand() * 1.7),
        height = 7 + rand() * 5.3,
        r = 5.38 + rand() * 3.4
      box(x, z, 0.4, 0.4, 0, 4.2, 5)
      stack(
        [
          level(x, 2.66, z, r * 0.46, r * 0.43, r * 0.134),
          level(x, height * 0.66, z, r * 0.88, r, r * 0.224),
          level(x + 0.35, height, z, r * 0.37, r * 0.42, r * 0.109),
        ],
        6,
      )
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setAttribute('style', new T.Float32BufferAttribute(styles, 3))
  geo.setIndex(index)
  const buildings = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      uniforms,
      vertexShader: cityVertex,
      fragmentShader: cityFragment,
      side: T.DoubleSide,
    }),
  )
  buildings.name = 'Beijing CBD'
  group.add(buildings)
  const lamps = new T.BufferGeometry()
  lamps.setAttribute('position', new T.Float32BufferAttribute(street, 3))
  lamps.setAttribute('mode', new T.Float32BufferAttribute(lights, 1))
  const signals = new T.Points(
    lamps,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader:
        motion +
        `
      attribute float mode;
      varying float type,fade;
      void main() {
        vec3 p=position;
        if(mode>.5)p.z+=drive(p.x);
        vec4 v=modelViewMatrix*vec4(p,1.);
        type=mode;
        gl_Position=projectionMatrix*v;
        float scale=mode<.5?8200.:2950.;
        gl_PointSize=clamp(scale/max(1.,-v.z),2.,35.);
        fade=exp(.0012*v.z)*(1.-smoothstep(966.,1260.,abs(p.z)));
      }`,
      fragmentShader: `
      varying float type,fade;
      uniform float exposureK;
      void main(){
        vec2 loc=gl_PointCoord-.5;
        float r=length(loc);
        vec3 tint=type<.5?vec3(1.,.633,.268):(type<1.5?vec3(.87,.892,1.):vec3(1.,.046,.005));
        float power=1.65*exp(-r*r*215.)+.54*exp(-r*8.);
        gl_FragColor=vec4(tint,power*fade*(1.-.69*exposureK));
      }`,
    }),
  )
  signals.name = 'Avenue lights'
  group.add(signals)
  const points = new T.BufferGeometry()
  points.setAttribute('position', new T.Float32BufferAttribute(beacons, 3))
  group.add(
    new T.Points(
      points,
      new T.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        vertexShader: `
      varying float dim;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(6500./(-p.z),2.,18.);
        dim=exp(.00067*p.z);
      }`,
        fragmentShader: `
      varying float dim;
      uniform float exposureK,phase;
      void main(){
        float r=length(gl_PointCoord-.5);
        float glow=(exp(-r*8.)+exp(-r*r*149.))*dim;
        gl_FragColor=vec4(1.,.103,.046,glow*(1.-.49*exposureK)*(.76+.24*cos(phase*46.)));
      }`,
      }),
    ),
  )
  return group
}

export function dawnScene(maps) {
  const scene = new T.Scene()
  const uniforms = {
    phase: { value: 0 },
    exposureK: { value: 0 },
    cloud: { value: maps[1] },
    stars: { value: maps[4] },
    source: { value: new T.Vector3() },
  }
  const blocks = city(uniforms)
  scene.add(sky(uniforms), blocks)
  const orientation = new T.Euler(0, 0, 0, 'YXZ')
  const { clamp, smoothstep } = T.MathUtils
  function pose(cam, p, ctrl, aspect, source, energy, arrival) {
    uniforms.phase.value = p
    uniforms.exposureK.value = energy
    uniforms.source.value.copy(source)
    const yaw = Math.atan2(-source.x, -source.z)
    blocks.rotation.y = yaw
    const wide = smoothstep(aspect, 0.51, 1.38)
    const pullBack = (183 * (1 - wide)) / Math.max(0.39, aspect)

    // Enter along the incident ray, then arc back towards the avenue.
    // Offset terms all have zero first derivative at the end of the
    // descent so that even the camera velocity matches the next shot.
    const horizontal = Math.hypot(source.x, source.z)
    const slope = horizontal / Math.max(0.18, source.y)
    const lift = 6800 * Math.pow(1 - arrival, 2.73)
    const enter = smoothstep(arrival, 0, 0.34)
    const arc = smoothstep(arrival, 0.095, 0.41) * (1 - smoothstep(arrival, 0.44, 1))
    cam.position
      .set(
        (-20 + 39 * p) * enter - 143 * arc,
        123 + 16 * p * enter + lift,
        (57 - 86 * p + pullBack) * enter + 1450 * arc - (lift + 123 * (1 - enter)) * slope,
      )
      .applyAxisAngle(Y, yaw)

    // Pitch continuously through nadir. lookAt with a fixed up vector
    // would introduce a half turn where the view becomes vertical.
    const pitch = clamp(0.246 + 0.073 * p + ctrl.y, -1.48, 1.48)
    const down = Math.atan2(-source.y, -horizontal)
    const blend = smoothstep(arrival, 0.014, 1)
    const tilt = pitch + (down + ctrl.y - pitch) * (1 - blend)
    const az = (0.045 - 0.079 * p) * enter + ctrl.x + 0.163 * arc
    const half = Math.atan(
      (0.84 + 0.187 * (1 - wide)) * (0.796 + 0.204 * blend) * Math.exp(clamp(ctrl.z, -1, 0.56)),
    )
    cam.up.copy(Y)
    cam.quaternion.setFromEuler(orientation.set(tilt, yaw - az, 0))
    cam.clearViewOffset()
    cam.fov = (half * 360) / Math.PI
    cam.near = 2
    cam.far = 12600
    cam.aspect = aspect
    cam.updateProjectionMatrix()
  }
  function update(cam, p, ctrl, aspect, source, energy) {
    pose(cam, p, ctrl, aspect, source, energy, 1)
  }
  function arrive(cam, p, ctrl, aspect, source, energy) {
    // Keep traffic, thin clouds and obstruction lights on the same clock
    // as the following twelve-second shot, with its start at phase zero.
    pose(cam, (p - 1) * (8 / 12), ctrl, aspect, source, energy, p)
  }
  return { scene, update, arrive }
}
