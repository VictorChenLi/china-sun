import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { VRButton } from "three/examples/jsm/webxr/VRButton.js";
import { XRControllerModelFactory } from "three/examples/jsm/webxr/XRControllerModelFactory.js";

/* ============================================================
   《中国太阳》 — 近地轨道镜面展开
   刘慈欣科幻场景 · three.js 写实向 demo
   ============================================================ */

// ---------- 3D 值噪声（用于程序化地球贴图，球面采样无缝） ----------
function makeNoise3D(seed = 1) {
  const hash = (x, y, z) => {
    const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 113.5) * 43758.5453;
    return n - Math.floor(n);
  };
  const sm = (t) => t * t * (3 - 2 * t);
  return (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const u = sm(x - xi), v = sm(y - yi), w = sm(z - zi);
    const c000 = hash(xi, yi, zi), c100 = hash(xi + 1, yi, zi);
    const c010 = hash(xi, yi + 1, zi), c110 = hash(xi + 1, yi + 1, zi);
    const c001 = hash(xi, yi, zi + 1), c101 = hash(xi + 1, yi, zi + 1);
    const c011 = hash(xi, yi + 1, zi + 1), c111 = hash(xi + 1, yi + 1, zi + 1);
    const x00 = c000 + (c100 - c000) * u, x10 = c010 + (c110 - c010) * u;
    const x01 = c001 + (c101 - c001) * u, x11 = c011 + (c111 - c011) * u;
    const y0 = x00 + (x10 - x00) * v, y1 = x01 + (x11 - x01) * v;
    return y0 + (y1 - y0) * w;
  };
}
function makeFbm(noise) {
  return (x, y, z, oct = 5) => {
    let a = 0.5, f = 1, s = 0;
    for (let i = 0; i < oct; i++) { s += a * noise(x * f, y * f, z * f); f *= 2; a *= 0.5; }
    return s;
  };
}

// ---------- 程序化贴图 ----------
function buildEarthTextures() {
  const W = 768, H = 384;
  const noise = makeNoise3D(7.3), fbm = makeFbm(noise);
  const noise2 = makeNoise3D(21.9), fbm2 = makeFbm(noise2);
  const noise3 = makeNoise3D(41.3), fbm3 = makeFbm(noise3);

  const day = document.createElement("canvas"); day.width = W; day.height = H;
  const lights = document.createElement("canvas"); lights.width = W; lights.height = H;
  const rough = document.createElement("canvas"); rough.width = W; rough.height = H;
  const bump = document.createElement("canvas"); bump.width = W; bump.height = H;
  const dctx = day.getContext("2d"), lctx = lights.getContext("2d");
  const rctx = rough.getContext("2d"), bctx = bump.getContext("2d");
  const dimg = dctx.createImageData(W, H), limg = lctx.createImageData(W, H);
  const rimg = rctx.createImageData(W, H), bimg = bctx.createImageData(W, H);

  for (let y = 0; y < H; y++) {
    const phi = ((y + 0.5) / H) * Math.PI;
    const sp = Math.sin(phi), cp = Math.cos(phi);
    for (let x = 0; x < W; x++) {
      const th = ((x + 0.5) / W) * Math.PI * 2;
      const dx = sp * Math.cos(th), dy = cp, dz = sp * Math.sin(th);
      // 域扭曲：让海岸线破碎、自然
      const wx = fbm3(dx * 1.6 + 13, dy * 1.6 + 13, dz * 1.6 + 13, 3) - 0.5;
      const wy = fbm3(dx * 1.6 + 47, dy * 1.6 + 47, dz * 1.6 + 47, 3) - 0.5;
      const land = fbm(dx * 2.1 + wx * 1.1 + 5, dy * 2.1 + wy * 1.1 + 5, dz * 2.1 + 5, 5);
      const detail = fbm2(dx * 6 + 9, dy * 6 + 9, dz * 6 + 9, 4);
      const lat = Math.abs(dy);
      const isLand = land > 0.52;
      let r, g, b, rf, el = 0;
      if (isLand) {
        el = Math.min(1, (land - 0.52) / 0.16);
        // 生物群系：纬度带 + 噪声调制
        const desert = Math.max(0, 1 - Math.abs(lat - 0.38) / 0.16) * (0.4 + detail * 0.6);
        const tundra = Math.max(0, (lat - 0.62) / 0.25);
        r = 52 + detail * 40; g = 78 + detail * 46; b = 40 + detail * 26; // 植被
        r += desert * (150 - r) * 0.8; g += desert * (128 - g) * 0.8; b += desert * (88 - b) * 0.8; // 荒漠带
        r += tundra * (120 - r); g += tundra * (112 - g); b += tundra * (100 - b); // 苔原
        r += el * 45 * detail; g += el * 40 * detail; b += el * 38 * detail; // 山地岩石
        rf = 205 + detail * 30; // 陆地粗糙
      } else {
        const depth = Math.min(1, (0.52 - land) / 0.18);
        // 近岸浅海青绿 → 深海墨蓝
        r = 10 + (1 - depth) * 36; g = 38 + (1 - depth) * 62 + detail * 6; b = 78 + (1 - depth) * 52;
        rf = 48 + depth * 14; // 海面光滑 → 阳光耀斑
      }
      // 极地冰盖
      const ice = Math.max(0, (lat - 0.86) / 0.14);
      if (ice > 0) {
        const k = Math.min(1, ice * 1.4);
        r += (235 - r) * k; g += (240 - g) * k; b += (245 - b) * k;
        rf += (175 - rf) * k;
      }
      const i = (y * W + x) * 4;
      dimg.data[i] = r; dimg.data[i + 1] = g; dimg.data[i + 2] = b; dimg.data[i + 3] = 255;
      rimg.data[i] = rf; rimg.data[i + 1] = rf; rimg.data[i + 2] = rf; rimg.data[i + 3] = 255;
      const bv = isLand ? 90 + el * 165 : 70;
      bimg.data[i] = bv; bimg.data[i + 1] = bv; bimg.data[i + 2] = bv; bimg.data[i + 3] = 255;

      // 夜面城市灯光：沿海陆地随机撒点
      let lr = 0, lg = 0, lb = 0;
      if (isLand && ice <= 0 && land < 0.62) {
        const h = noise(dx * 90 + 3, dy * 90 + 3, dz * 90 + 3);
        if (h > 0.88) {
          const s = (h - 0.88) / 0.12;
          lr = 255 * s; lg = 190 * s; lb = 110 * s;
        }
      }
      limg.data[i] = lr; limg.data[i + 1] = lg; limg.data[i + 2] = lb; limg.data[i + 3] = 255;
    }
  }
  dctx.putImageData(dimg, 0, 0);
  lctx.putImageData(limg, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  bctx.putImageData(bimg, 0, 0);
  // 轻微模糊灯光让光点晕开
  lctx.globalAlpha = 0.6; lctx.filter = "blur(1px)"; lctx.drawImage(lights, 0, 0); lctx.filter = "none"; lctx.globalAlpha = 1;

  // 云层 alpha
  const CW = 512, CH = 256;
  const clouds = document.createElement("canvas"); clouds.width = CW; clouds.height = CH;
  const cctx = clouds.getContext("2d");
  const cimg = cctx.createImageData(CW, CH);
  const cn = makeNoise3D(55.7), cf = makeFbm(cn);
  for (let y = 0; y < CH; y++) {
    const phi = ((y + 0.5) / CH) * Math.PI;
    const sp = Math.sin(phi), cp = Math.cos(phi);
    for (let x = 0; x < CW; x++) {
      const th = ((x + 0.5) / CW) * Math.PI * 2;
      const dx = sp * Math.cos(th), dy = cp, dz = sp * Math.sin(th);
      let c = cf(dx * 3.4 + 2, dy * 3.4 + 2, dz * 3.4 + 2, 5);
      c = Math.max(0, Math.min(1, (c - 0.5) / 0.2));
      const v = Math.pow(c, 1.4) * 235;
      const i = (y * CW + x) * 4;
      cimg.data[i] = v; cimg.data[i + 1] = v; cimg.data[i + 2] = v; cimg.data[i + 3] = 255;
    }
  }
  cctx.putImageData(cimg, 0, 0);
  return { day, lights, clouds, rough, bump };
}

function radialGlowTexture(size, stops) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); return t;
}

// ---------- 镜元贴图：接缝框架 + 拉丝纹 + 粗糙度 ----------
function buildTileTextures() {
  const S = 256;
  const map = document.createElement("canvas"); map.width = map.height = S;
  const rough = document.createElement("canvas"); rough.width = rough.height = S;
  const mctx = map.getContext("2d"), rctx = rough.getContext("2d");

  const hexPath = (ctx, r) => {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  // 颜色贴图：镜膜底色 + 拉丝
  mctx.fillStyle = "#f3f6ff"; mctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 130; i++) {
    mctx.strokeStyle = `rgba(${200 + (Math.random() * 40) | 0},${205 + (Math.random() * 35) | 0},${225 + (Math.random() * 30) | 0},${0.05 + Math.random() * 0.1})`;
    mctx.lineWidth = 0.5 + Math.random() * 1.2;
    const y = Math.random() * S;
    mctx.beginPath(); mctx.moveTo(0, y); mctx.lineTo(S, y + (Math.random() - 0.5) * 8); mctx.stroke();
  }
  // 暗色接缝框 + 内侧亮棱线 + 角落铆点
  hexPath(mctx, 121); mctx.strokeStyle = "rgba(28,32,42,0.95)"; mctx.lineWidth = 7; mctx.stroke();
  hexPath(mctx, 114); mctx.strokeStyle = "rgba(255,255,255,0.35)"; mctx.lineWidth = 1.5; mctx.stroke();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    mctx.fillStyle = "rgba(40,45,58,0.9)";
    mctx.beginPath(); mctx.arc(S / 2 + Math.cos(a) * 106, S / 2 + Math.sin(a) * 106, 3.2, 0, 7); mctx.fill();
  }

  // 粗糙度贴图（暗 = 光滑镜面）
  rctx.fillStyle = "#101010"; rctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) {
    rctx.strokeStyle = `rgba(255,255,255,${0.02 + Math.random() * 0.05})`;
    rctx.lineWidth = 0.5 + Math.random() * 1.5;
    const y = Math.random() * S;
    rctx.beginPath(); rctx.moveTo(0, y); rctx.lineTo(S, y + (Math.random() - 0.5) * 8); rctx.stroke();
  }
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = 6 + Math.random() * 20;
    const g = rctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,255,255,0.10)"); g.addColorStop(1, "rgba(255,255,255,0)");
    rctx.fillStyle = g; rctx.beginPath(); rctx.arc(x, y, r, 0, 7); rctx.fill();
  }
  hexPath(rctx, 121); rctx.strokeStyle = "rgba(190,190,190,0.9)"; rctx.lineWidth = 7; rctx.stroke();

  return { map, rough };
}

// ---------- 背景音乐：程序化"星海"环境音（Web Audio 实时合成，无歌词/无版权，页面自包含） ----------
// 深空漂浮感：开放五度/八度长音铺底 + 极缓的音量涌动 + 高频微光泛音 + 缓慢的主滤波扫频 + 程序化混响
function createSpaceAmbience() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  const master = ctx.createGain();
  master.gain.value = 0.0001;
  const masterLP = ctx.createBiquadFilter();
  masterLP.type = "lowpass"; masterLP.frequency.value = 1400; masterLP.Q.value = 0.3;
  master.connect(masterLP).connect(ctx.destination);

  // 程序化混响（生成一段指数衰减噪声作为脉冲响应）
  const conv = ctx.createConvolver();
  const len = Math.floor(ctx.sampleRate * 4);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  conv.buffer = ir;
  const revGain = ctx.createGain(); revGain.gain.value = 0.7;
  conv.connect(revGain).connect(master);
  const send = (n) => { n.connect(master); n.connect(conv); };

  const nodes = [];
  // 铺底和声：开放五度与八度（A E A E A）——空旷、不含明确三度，太空感
  const chord = [55, 82.41, 110, 164.81, 220];
  chord.forEach((f, i) => {
    const o = ctx.createOscillator();
    o.type = i < 3 ? "sine" : "triangle";
    o.frequency.value = f;
    o.detune.value = Math.random() * 8 - 4;
    const g = ctx.createGain();
    const base = (i < 3 ? 0.09 : 0.05) * (1 - i * 0.07);
    g.gain.value = base;
    o.connect(g); send(g);
    // 极缓音量涌动
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.02 + Math.random() * 0.05;
    const lg = ctx.createGain(); lg.gain.value = base * 0.7;
    lfo.connect(lg).connect(g.gain);
    o.start(); lfo.start();
    nodes.push(o, lfo);
  });

  // 高频微光泛音：两条失谐高音正弦 + 缓慢颤音
  [1320, 1760].forEach((f, i) => {
    const o = ctx.createOscillator(); o.type = "sine";
    o.frequency.value = f; o.detune.value = i ? 6 : -6;
    const g = ctx.createGain(); g.gain.value = 0.012;
    o.connect(g); send(g);
    const trem = ctx.createOscillator(); trem.frequency.value = 0.07 + i * 0.03;
    const tg = ctx.createGain(); tg.gain.value = 0.01;
    trem.connect(tg).connect(g.gain);
    o.start(); trem.start();
    nodes.push(o, trem);
  });

  // 极缓主滤波扫频，让音色缓慢流动
  const sweep = ctx.createOscillator(); sweep.frequency.value = 0.015;
  const sweepG = ctx.createGain(); sweepG.gain.value = 700;
  sweep.connect(sweepG).connect(masterLP.frequency);
  sweep.start(); nodes.push(sweep);

  const TARGET = 0.32;
  const setEnabled = (on) => {
    if (ctx.state === "suspended") ctx.resume();
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now);
    master.gain.exponentialRampToValueAtTime(on ? TARGET : 0.0001, now + (on ? 3.5 : 1.4));
  };
  const dispose = () => {
    try { nodes.forEach((n) => n.stop && n.stop()); } catch (e) {}
    setTimeout(() => { try { ctx.close(); } catch (e) {} }, 300);
  };
  return { setEnabled, dispose };
}

// ---------- 国际化：中文 / English ----------
const I18N = {
  zh: {
    title: "中国太阳",
    titleFamily: '"Songti SC","STSong","Noto Serif SC","SimSun",serif',
    subtitle: "近地轨道 · 反射镜面展开",
    hud: "同步轨道 36 000 km · 反射面积 30 000 km² · 217 镜元 · 镜面农夫 60 人",
    hint: "拖动旋转 · 滚轮 / 双指缩放",
    btnCities: "照亮城市", btnWalk: "镜面行走", btnDeploy: "镜面展开",
    music: "星海之声", on: "开", off: "关", langBtn: "EN",
    walkLabel: "镜面行走 · 银色平原 · 镜面农夫巡行",
    cities: [
      "京津地区 · 首次投射光斑",
      "上海 · 东部沿海",
      "大西北 · 水娃的家乡造雪",
      "东京 · 举办奥运的不夜城",
      "乞力马扎罗 · 融雪缓解非洲干旱",
    ],
    standby: "展开序列待命 …",
    truss: (p) => `主桁架与外环伸展 · ${p}%`,
    mast: "桅杆竖立 · 天线展开",
    film: (d, n) => `镜膜展开 · ${d}/${n} 镜元锁定`,
    calib: (p) => `镜面张紧校准 · 反射功率 ${p}%`,
    transit: "检测到镜元故障 · 二号艇前往作业点",
    repairing: "二号艇检修中",
    restored: "检修完成 · 系统自检通过",
    ready: (online, st) => `镜面就绪 · ${online}/217 镜元在线 · ${st}`,
  },
  en: {
    title: "The Chinese Sun",
    titleFamily: '"Times New Roman",Georgia,serif',
    subtitle: "LOW EARTH ORBIT · MIRROR DEPLOYMENT",
    hud: "GEO 36,000 km · Reflector 30,000 km² · 217 panels · 60 mirror farmers",
    hint: "Drag to rotate · Scroll / pinch to zoom",
    btnCities: "Light Cities", btnWalk: "Mirror Walk", btnDeploy: "Redeploy",
    music: "Starsea Ambience", on: "On", off: "Off", langBtn: "中",
    walkLabel: "Mirror Walk · The Silver Plain · Mirror Farmers on Patrol",
    cities: [
      "Beijing–Tianjin · First light spot",
      "Shanghai · East coast",
      "The Northwest · Snow for Shuiwa's homeland",
      "Tokyo · Olympic city of endless night",
      "Kilimanjaro · Melting snow to ease Africa's drought",
    ],
    standby: "Deployment sequence on standby …",
    truss: (p) => `Main truss & outer ring extending · ${p}%`,
    mast: "Mast erecting · Antenna deploying",
    film: (d, n) => `Mirror film unfurling · ${d}/${n} panels locked`,
    calib: (p) => `Mirror tensioning · Reflected power ${p}%`,
    transit: "Panel fault detected · Pod 2 en route",
    repairing: "Pod 2 servicing",
    restored: "Service complete · self-check passed",
    ready: (online, st) => `Mirror ready · ${online}/217 panels online · ${st}`,
  },
};

export default function ChinaSunMirror() {
  const mountRef = useRef(null);
  const statusRef = useRef(null);
  const barRef = useRef(null);
  const sceneLabelRef = useRef(null);
  const apiRef = useRef({ redeploy: () => {}, setMode: () => {} });
  const [scene, setScene] = useState("orbit");
  const ytRef = useRef(null); // 隐藏的 YouTube 背景音乐 iframe
  const vrBtnRef = useRef(null); // three.js VRButton（DOM，随 UI 一起淡入淡出）
  const [audioOn, setAudioOn] = useState(false);
  const [lang, setLang] = useState("zh");
  const langRef = useRef("zh");           // 供动画循环内实时读取当前语言
  const refreshLabelRef = useRef(() => {}); // 语言切换时刷新场景标题
  useEffect(() => { langRef.current = lang; refreshLabelRef.current(); }, [lang]);
  const t = I18N[lang];

  // UI 自动隐藏：10 秒无操作后淡出，任意交互重新显示
  const [uiVisible, setUiVisible] = useState(true);
  const uiVisibleRef = useRef(true);
  useEffect(() => {
    let timer;
    const setVis = (v) => { if (uiVisibleRef.current !== v) { uiVisibleRef.current = v; setUiVisible(v); } };
    const show = () => { setVis(true); clearTimeout(timer); timer = setTimeout(() => setVis(false), 10000); };
    show();
    const evs = ["pointerdown", "pointermove", "wheel", "keydown", "touchstart"];
    evs.forEach((e) => window.addEventListener(e, show, { passive: true }));
    return () => { clearTimeout(timer); evs.forEach((e) => window.removeEventListener(e, show)); };
  }, []);
  const uiFade = { opacity: uiVisible ? 1 : 0, transition: "opacity 0.6s ease" };
  // three.js VRButton 在 React 外，单独随 UI 淡入淡出
  useEffect(() => {
    const b = vrBtnRef.current;
    if (!b) return;
    b.style.opacity = uiVisible ? "0.6" : "0";
    b.style.pointerEvents = uiVisible ? "auto" : "none";
  }, [uiVisible]);

  // 背景音乐：隐藏的 YouTube 内嵌播放器，由已有的“星海之声”开关控制（不新增任何可见元素）
  const YT_ID = "5gO0xpY_Y3E";
  const YT_SRC = `https://www.youtube.com/embed/${YT_ID}?autoplay=1&loop=1&playlist=${YT_ID}&controls=0&disablekb=1&modestbranding=1&playsinline=1&rel=0`;
  const toggleAudio = () => {
    const next = !audioOn;
    const f = ytRef.current;
    if (f) f.src = next ? YT_SRC : "about:blank"; // 点击（用户手势）内设置 autoplay 源 → 允许带声播放
    setAudioOn(next);
  };

  // 卸载时停止音乐
  useEffect(() => () => { if (ytRef.current) ytRef.current.src = "about:blank"; }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let disposed = false;

    // ---------- 渲染器 ----------
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.style.touchAction = "none";
    mount.appendChild(renderer.domElement);

    // ---------- WebXR（Meta Quest） ----------
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType("local-floor");
    const vrButton = VRButton.createButton(renderer);
    vrButton.style.transition = "opacity 0.6s ease";
    document.body.appendChild(vrButton);
    vrBtnRef.current = vrButton;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000104);

    const camera = new THREE.PerspectiveCamera(46, mount.clientWidth / mount.clientHeight, 0.1, 5000);
    const rig = new THREE.Group();
    rig.add(camera);
    scene.add(rig);

    // 后处理：真正的 UnrealBloom（阈值只让太阳、光斑、火花等高亮部分泛光）
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(
      new THREE.Vector2(mount.clientWidth, mount.clientHeight), 0.55, 0.45, 0.82
    ));

    // ---------- 场景几何布局 ----------
    const EARTH_DIR = new THREE.Vector3(0.25, -0.72, -0.65).normalize();
    const EARTH_DIST = 135, EARTH_R = 100;
    const earthPos = EARTH_DIR.clone().multiplyScalar(EARTH_DIST);
    const SUN_DIR = new THREE.Vector3(-0.8, -0.16, -0.58).normalize(); // 太阳在地球背面 → 镜头这侧是黑暗面
    const sunPos = SUN_DIR.clone().multiplyScalar(1200);
    // 镜面法线 = 太阳方向与地球方向的角平分线（把阳光反射向地球）
    const mirrorNormal = SUN_DIR.clone().add(EARTH_DIR).normalize();
    // 取景中心：略偏向光柱路径，让镜面、光柱、光斑同框
    const LOOK = EARTH_DIR.clone().multiplyScalar(14);

    // ---------- 灯光 ----------
    const sunLight = new THREE.DirectionalLight(0xfff3e0, 2.6);
    sunLight.position.copy(sunPos);
    scene.add(sunLight);
    scene.add(new THREE.AmbientLight(0x1a2233, 0.7));
    // 地球反照（earthshine）— 强度调低，避免把夜面洗成灰白、丢失昼夜对比
    const earthShine = new THREE.DirectionalLight(0x6f9fd8, 0.16);
    earthShine.position.copy(earthPos.clone().negate());
    earthShine.target.position.copy(earthPos);
    scene.add(earthShine, earthShine.target);

    // ---------- 星空 ----------
    {
      const N = 4200, pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
      const band = new THREE.Vector3(0.3, 1, 0.15).normalize(); // 银河带法线
      for (let i = 0; i < N; i++) {
        // 均匀球面采样（r128 无 randomDirection）
        const u = Math.random() * 2 - 1;
        const a = Math.random() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        let v = new THREE.Vector3(s * Math.cos(a), u, s * Math.sin(a));
        // 1/3 的星聚向银河带
        if (i % 3 === 0) {
          const d = v.dot(band);
          v.addScaledVector(band, -d * 0.82).normalize();
        }
        v.multiplyScalar(1600 + Math.random() * 400);
        pos.set([v.x, v.y, v.z], i * 3);
        const m = 0.35 + Math.pow(Math.random(), 3) * 0.65;
        const warm = Math.random();
        col.set([m * (0.85 + warm * 0.15), m * (0.88 + warm * 0.07), m * (0.95 - warm * 0.1)], i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      const m = new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, depthWrite: false });
      scene.add(new THREE.Points(g, m));
    }

    // ---------- 地球 ----------
    const tex = buildEarthTextures();
    const dayTex = new THREE.CanvasTexture(tex.day); dayTex.encoding = THREE.sRGBEncoding;
    const lightsTex = new THREE.CanvasTexture(tex.lights);
    const cloudTex = new THREE.CanvasTexture(tex.clouds);
    const roughTex = new THREE.CanvasTexture(tex.rough);

    const earthGroup = new THREE.Group();
    earthGroup.position.copy(earthPos);
    earthGroup.rotation.z = 0.41; // 自转轴倾角
    scene.add(earthGroup);

    // 地表：白昼漫反射 + 晨昏线海面高光 + 夜面城市灯光 + 中国太阳反光在暗面显影地貌，一体着色
    // （统一在一个 shader 里做，避免"白昼贴图被环境光调暗"式的灰蒙蒙夜面）
    const groundMat = new THREE.ShaderMaterial({
      uniforms: {
        uDayMap: { value: dayTex },
        uNightMap: { value: lightsTex },
        uRoughMap: { value: roughTex },
        uSunDir: { value: SUN_DIR.clone() },
        uMirrorDir: { value: EARTH_DIR.clone().negate() }, // 地表→镜面（中国太阳）方向，近似恒定
        uMirrorColor: { value: new THREE.Vector3(1.0, 0.93, 0.74) },
        uMirrorStrength: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv; varying vec3 vWN; varying vec3 vWorldPos;
        void main(){
          vUv = uv;
          vWN = normalize(mat3(modelMatrix) * normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        uniform sampler2D uDayMap; uniform sampler2D uNightMap; uniform sampler2D uRoughMap;
        uniform vec3 uSunDir; uniform vec3 uMirrorDir; uniform vec3 uMirrorColor; uniform float uMirrorStrength;
        varying vec2 vUv; varying vec3 vWN; varying vec3 vWorldPos;
        void main(){
          vec3 N = normalize(vWN);
          vec3 dayCol = texture2D(uDayMap, vUv).rgb;
          vec3 nightCol = texture2D(uNightMap, vUv).rgb;
          float rough = texture2D(uRoughMap, vUv).r;

          // 晨昏线：清晰的昼夜分界（保留一薄条暮光带，避免硬到失真）
          float sunNdotL = dot(N, uSunDir);
          float dayMix = smoothstep(-0.02, 0.03, sunNdotL);

          // 白昼漫反射，靠近晨昏线略压暗，模拟大气减光
          vec3 dayShaded = dayCol * clamp(sunNdotL * 1.3 + 0.25, 0.0, 1.15);

          // 海面日耀斑（低粗糙度=海洋），收紧范围与强度，避免整片"发亮塑料"感
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 halfV = normalize(uSunDir + viewDir);
          float oceanMask = pow(clamp(1.0 - rough, 0.0, 1.0), 3.0);
          float spec = pow(max(dot(N, halfV), 0.0), 200.0) * oceanMask * clamp(sunNdotL * 2.0, 0.0, 1.0);
          dayShaded += vec3(1.0, 0.97, 0.88) * spec * 2.2;

          // 夜面：近乎纯黑 + 城市灯光
          // 夜灯贴图自带一层暗蓝背景（蓝通道≈红绿两倍），直接用会把夜面染成紫蓝色，
          // 所以按亮度阈值只提取真正的城市灯，并统一染成暖黄，背景（海洋/陆地）归于纯黑
          float nightMask = 1.0 - dayMix;
          float nl = max(max(nightCol.r, nightCol.g), nightCol.b);
          float cityLights = smoothstep(0.16, 0.5, nl);
          vec3 nightShaded = vec3(1.0, 0.82, 0.52) * cityLights * 1.5 * nightMask;

          // 中国太阳反光：在夜面打出一个"小圆斑"，把这一小片地表照亮到近似白昼的亮度
          // （不是照亮整个朝向镜面的半球——原著里光斑只覆盖京津那样的一小块区域）
          float mirrorCos = dot(N, uMirrorDir);
          // 以次镜点（法线朝向镜面处）为中心的紧致小圆斑：内 ~6° 满亮，~11° 渐隐到 0
          // （半径压在夜面 17° 余量内，使圆斑完整落在暗面、不与晨昏线相连）
          float spot = smoothstep(0.982, 0.9945, mirrorCos);
          // 圆斑内按"当地正午"照亮地表原色，亮度对齐白昼面：显影地貌（大陆/海洋/云）
          // 而非一团纯白光斑——强度压低，避免过曝
          vec3 mirrorLit = dayCol * uMirrorColor * spot * nightMask * uMirrorStrength * 0.5;

          vec3 color = dayShaded * dayMix + nightShaded + mirrorLit;
          gl_FragColor = vec4(color, 1.0);
        }`,
    });
    const earth = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, 96, 64), groundMat);
    earthGroup.add(earth);

    // 云层
    const cloudMat = new THREE.MeshLambertMaterial({
      color: 0xffffff, alphaMap: cloudTex, transparent: true, depthWrite: false, opacity: 0.9,
    });
    const cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R * 1.008, 96, 64), cloudMat);
    earthGroup.add(cloudMesh);

    // —— 真实卫星贴图（NASA Blue Marble 全分辨率，本地 public/textures）——
        const TEX_BASE = import.meta.env.BASE_URL + "textures/";
    const TEX_DATA = {
      day: TEX_BASE + "earth_atmos_4096.jpg",
      normal: TEX_BASE + "earth_normal_2048.jpg",
      spec: TEX_BASE + "earth_specular_2048.jpg",
      clouds: TEX_BASE + "earth_clouds_2048.png",
      lights: TEX_BASE + "earth_lights_2048.png",
    };
    {
      const loader = new THREE.TextureLoader();
      const apply = (url, fn) => loader.load(url, (t) => { if (!disposed) fn(t); });
      // 高光图（海洋亮）取反 → 粗糙度图（海洋暗/光滑）
      const specToRoughness = (tex) => {
        const img = tex.image;
        const c = document.createElement("canvas");
        c.width = img.width; c.height = img.height;
        const cx = c.getContext("2d");
        cx.drawImage(img, 0, 0);
        cx.globalCompositeOperation = "difference";
        cx.fillStyle = "#fff"; cx.fillRect(0, 0, c.width, c.height);
        cx.globalCompositeOperation = "lighten"; // 抬高下限，海面不至于变成纯镜面
        cx.fillStyle = "#2e2e2e"; cx.fillRect(0, 0, c.width, c.height);
        return new THREE.CanvasTexture(c);
      };
      apply(TEX_DATA.day, (t) => {
        t.encoding = THREE.sRGBEncoding;
        groundMat.uniforms.uDayMap.value = t;
      });
      apply(TEX_DATA.spec, (t) => {
        groundMat.uniforms.uRoughMap.value = specToRoughness(t);
      });
      // 云图的云量存于 alpha 通道（RGB 近乎全白），而 alphaMap 采样绿通道 →
      // 需把 alpha 转成亮度图，否则云层变成一层近乎不透明的灰白壳
      apply(TEX_DATA.clouds, (t) => {
        const img = t.image;
        const c = document.createElement("canvas");
        c.width = img.width; c.height = img.height;
        const cx = c.getContext("2d");
        cx.drawImage(img, 0, 0);
        const id = cx.getImageData(0, 0, c.width, c.height);
        const d = id.data;
        for (let i = 0; i < d.length; i += 4) {
          d[i] = d[i + 1] = d[i + 2] = d[i + 3];
          d[i + 3] = 255;
        }
        cx.putImageData(id, 0, 0);
        cloudMat.alphaMap = new THREE.CanvasTexture(c);
        cloudMat.needsUpdate = true;
      });
      apply(TEX_DATA.lights, (t) => {
        t.encoding = THREE.sRGBEncoding;
        groundMat.uniforms.uNightMap.value = t;
      });
    }

    // 大气：外侧辉光 + 边缘薄雾 —— 亮度随昼夜面朝向衰减，避免夜面也泛蓝光晕
    const atmoVertex = `
      varying vec3 vN; varying vec3 vWN;
      void main(){
        vN = normalize(normalMatrix * normal);
        vWN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`;
    const atmoOuter = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_R * 1.045, 64, 48),
      new THREE.ShaderMaterial({
        uniforms: { uSunDir: { value: SUN_DIR.clone() } },
        vertexShader: atmoVertex,
        fragmentShader: `uniform vec3 uSunDir; varying vec3 vN; varying vec3 vWN;
          void main(){
            float i = pow(0.72 - dot(vN, vec3(0.,0.,1.)), 3.2);
            float dayFactor = smoothstep(-0.55, 0.35, dot(vWN, uSunDir));
            float sunlit = mix(0.05, 1.0, dayFactor); // 夜面仅余极弱高层大气辉光
            gl_FragColor = vec4(0.28,0.52,1.0,1.0) * i * sunlit; }`,
        side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
      })
    );
    atmoOuter.position.copy(earthPos); scene.add(atmoOuter);
    const atmoRim = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_R * 1.012, 64, 48),
      new THREE.ShaderMaterial({
        uniforms: { uSunDir: { value: SUN_DIR.clone() } },
        vertexShader: atmoVertex,
        fragmentShader: `uniform vec3 uSunDir; varying vec3 vN; varying vec3 vWN;
          void main(){
            float i = pow(1.0 - abs(dot(vN, vec3(0.,0.,1.))), 3.0) * 0.55;
            float dayFactor = smoothstep(-0.55, 0.35, dot(vWN, uSunDir));
            float sunlit = mix(0.05, 1.0, dayFactor);
            gl_FragColor = vec4(0.45,0.65,1.0,1.0) * i * sunlit; }`,
        blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
      })
    );
    atmoRim.position.copy(earthPos); scene.add(atmoRim);

    // ---------- 太阳辉光 ----------
    const glowTex = radialGlowTexture(256, [
      [0, "rgba(255,255,255,1)"], [0.12, "rgba(255,244,220,0.95)"],
      [0.3, "rgba(255,214,150,0.45)"], [0.6, "rgba(255,180,110,0.12)"], [1, "rgba(255,160,90,0)"],
    ]);
    const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    }));
    sunSprite.position.copy(sunPos); sunSprite.scale.set(420, 420, 1); scene.add(sunSprite);
    const streak = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5,
    }));
    streak.position.copy(sunPos); streak.scale.set(1500, 46, 1); scene.add(streak);

    // ---------- 镜面（中国太阳本体） ----------
    const mirrorGroup = new THREE.Group();
    mirrorGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), mirrorNormal);
    scene.add(mirrorGroup);

    const cubeRT = new THREE.WebGLCubeRenderTarget(256, {
      generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    });
    cubeRT.texture.encoding = THREE.sRGBEncoding;
    const cubeCam = new THREE.CubeCamera(0.5, 3000, cubeRT);
    scene.add(cubeCam);

    const HEX_R = 1.12, RINGS = 8;
    const tileGeo = new THREE.CircleGeometry(HEX_R * 0.985, 6);
    const tt = buildTileTextures();
    const tileMap = new THREE.CanvasTexture(tt.map); tileMap.encoding = THREE.sRGBEncoding;
    const tileRough = new THREE.CanvasTexture(tt.rough);
    const tileMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: tileMap, metalness: 1.0,
      roughness: 1.0, roughnessMap: tileRough,
      envMap: cubeRT.texture, envMapIntensity: 1.35,
    });
    // 离线镜元（哑光失效）与故障镜元（闪烁待修）
    const damagedMat = new THREE.MeshStandardMaterial({
      color: 0x565b66, map: tileMap, metalness: 0.85, roughness: 0.55,
      envMap: cubeRT.texture, envMapIntensity: 0.4,
    });
    const flickerMat = new THREE.MeshStandardMaterial({
      color: 0x565b66, map: tileMap, metalness: 0.85, roughness: 0.5,
      emissive: 0xff5522, emissiveIntensity: 0,
      envMap: cubeRT.texture, envMapIntensity: 0.4,
    });
    const backMat = new THREE.MeshStandardMaterial({ color: 0x1a1d24, metalness: 0.6, roughness: 0.7 });

    const tiles = [];
    for (let q = -RINGS; q <= RINGS; q++) {
      for (let r = -RINGS; r <= RINGS; r++) {
        const s = -q - r;
        if (Math.max(Math.abs(q), Math.abs(r), Math.abs(s)) > RINGS) continue;
        const ring = Math.max(Math.abs(q), Math.abs(r), Math.abs(s));
        const x = HEX_R * 1.5 * q;
        const y = HEX_R * Math.sqrt(3) * (r + q / 2);
        const pivot = new THREE.Group();
        // 最终位置与折叠收纳位置（发射构型：环绕中枢的紧凑堆栈）
        pivot.userData.fx = x; pivot.userData.fy = y;
        const pr = Math.hypot(x, y) || 1;
        pivot.userData.px = (x / pr) * 1.45;
        pivot.userData.py = (y / pr) * 1.45;
        pivot.userData.pz = -0.32 - ring * 0.07;
        pivot.position.set(pivot.userData.px, pivot.userData.py, pivot.userData.pz);
        const front = new THREE.Mesh(tileGeo, tileMat);
        front.rotation.z = Math.PI / 6;
        const back = new THREE.Mesh(tileGeo, backMat);
        back.rotation.z = Math.PI / 6; back.rotation.y = Math.PI; back.position.z = -0.02;
        pivot.add(front, back);
        // 微小随机倾角 → 镜元反光的细碎变化
        pivot.userData.baseRx = (Math.random() - 0.5) * 0.02;
        pivot.userData.baseRy = (Math.random() - 0.5) * 0.02;
        pivot.userData.delay = ring * 0.36 + Math.random() * 0.28;
        pivot.userData.flip = (q + r) % 2 === 0 ? 1 : -1;
        pivot.userData.ring = ring;
        pivot.userData.ph = Math.random() * Math.PI * 2;
        pivot.userData.front = front;
        mirrorGroup.add(pivot);
        tiles.push(pivot);
      }
    }
    // —— 部署时间线：桁架伸展 → 桅杆/张力索 → 镜膜展开 → 张紧校准 ——
    const P3_START = 3.4;                                  // 镜膜展开起点
    const TILE_TOTAL = RINGS * 0.36 + 0.28 + 0.95;         // 镜膜展开耗时
    const CALIB = 3.5;                                     // 校准波耗时
    const DEPLOY_TOTAL = P3_START + TILE_TOTAL + CALIB;

    // 3 个镜元离线：2 个哑光失效，1 个故障闪烁（正在检修）
    const offline = [];
    while (offline.length < 3) {
      const c = tiles[Math.floor(Math.random() * tiles.length)];
      if (c.userData.ring > 1 && !offline.includes(c)) offline.push(c);
    }
    offline[0].userData.front.material = damagedMat;
    offline[1].userData.front.material = damagedMat;
    offline[2].userData.front.material = flickerMat;
    let repairTile = offline[2];
    let repairState = "REPAIRING"; // TRANSIT → REPAIRING → RESTORED → (新故障) → TRANSIT
    let repairTimer = 14;
    // 检修火花、作业照明与修复闪光
    const sparkSpr = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xbfe0ff,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0,
    }));
    sparkSpr.scale.set(0.7, 0.7, 1); mirrorGroup.add(sparkSpr);
    const sparkLight = new THREE.PointLight(0x99ccff, 0, 7);
    mirrorGroup.add(sparkLight);
    const flashSpr = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xfff4dd,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0,
    }));
    flashSpr.scale.set(3.2, 3.2, 1); mirrorGroup.add(flashSpr);

    // 支撑结构：中枢 + 桁架 + 外环
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.35, 1.0, 12),
      new THREE.MeshStandardMaterial({ color: 0x8b909c, metalness: 0.85, roughness: 0.35 })
    );
    hub.rotation.x = Math.PI / 2; hub.position.z = -0.55; mirrorGroup.add(hub);

    // 控制站：全密封圆柱体，坐落在六条主桁架的汇聚点（"镜面农夫"们在冷寂太空中唯一的家）
    const station = new THREE.Group();
    station.position.z = -1.5;
    mirrorGroup.add(station);
    const stationHull = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.62, 1.7, 16),
      new THREE.MeshStandardMaterial({ color: 0xc4c9d4, metalness: 0.55, roughness: 0.4 })
    );
    stationHull.rotation.x = Math.PI / 2;
    station.add(stationHull);
    const stationCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xc4c9d4, metalness: 0.55, roughness: 0.4 })
    );
    stationCap.rotation.x = -Math.PI / 2; stationCap.position.z = -0.85;
    station.add(stationCap);
    // 舷窗：一圈暖黄色的小窗，暗示常年有人居住
    const winMat = new THREE.MeshStandardMaterial({
      color: 0x30281a, emissive: 0xffd9a0, emissiveIntensity: 3.2, metalness: 0.2, roughness: 0.6,
    });
    for (let ring = 0; ring < 2; ring++) {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + ring * 0.31;
        const win = new THREE.Mesh(new THREE.CircleGeometry(0.055, 8), winMat);
        win.position.set(Math.cos(a) * 0.625, Math.sin(a) * 0.625, -0.2 - ring * 0.5);
        win.rotation.y = Math.PI / 2; win.rotation.z = a;
        station.add(win);
      }
    }
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x3a3f4a, metalness: 0.8, roughness: 0.5 });
    const discR = HEX_R * 1.5 * RINGS + HEX_R;
    // 六根主桁架：从中枢望远镜式伸出（缩放 pivot 的 y 即伸展）
    const trussPivots = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const pv = new THREE.Group();
      pv.position.set(0, 0, -0.14);
      pv.rotation.z = a - Math.PI / 2;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, discR, 6), trussMat);
      m.position.y = discR / 2;
      pv.add(m);
      pv.scale.y = 0.02;
      mirrorGroup.add(pv);
      trussPivots.push(pv);
    }
    // 外围结构统一放入 rimGroup，随部署整体撑开
    const rimGroup = new THREE.Group();
    rimGroup.scale.set(0.08, 0.08, 1);
    mirrorGroup.add(rimGroup);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(discR, 0.09, 8, 72), trussMat);
    rim.position.z = -0.1; rimGroup.add(rim);

    // —— 结构细节 ——
    // 次级环桁架
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(discR * 0.55, 0.055, 8, 64), trussMat);
    ring2.position.z = -0.12; rimGroup.add(ring2);
    // 背面桅杆 + 伞骨式张力索（12 根，从桅顶拉向外环）
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 3.4, 8), trussMat);
    mast.rotation.x = Math.PI / 2; mast.position.z = -0.75; mast.scale.y = 0.02;
    mirrorGroup.add(mast);
    const wireMat = new THREE.LineBasicMaterial({ color: 0x707886, transparent: true, opacity: 0 });
    {
      const pts = [];
      const tip = new THREE.Vector3(0, 0, -4.0);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        pts.push(tip.clone(), new THREE.Vector3(Math.cos(a) * discR, Math.sin(a) * discR, -0.1));
      }
      const wg = new THREE.BufferGeometry().setFromPoints(pts);
      rimGroup.add(new THREE.LineSegments(wg, wireMat));
    }
    // 通讯天线碟（桅顶，随桅杆升起后展开）
    const dish = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xd8dce6, metalness: 0.7, roughness: 0.35, side: THREE.DoubleSide })
    );
    dish.position.set(0, 0, -0.8); dish.rotation.x = -Math.PI / 2.6; dish.scale.setScalar(0.01);
    mirrorGroup.add(dish);
    // 舷缘设备舱 + 航行灯 + 姿控推进器
    const modMat = new THREE.MeshStandardMaterial({ color: 0x4a505c, metalness: 0.8, roughness: 0.45 });
    const navLights = [], thrusters = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.4, 0.42), modMat);
      box.position.set(Math.cos(a) * discR, Math.sin(a) * discR, -0.12);
      box.rotation.z = a;
      rimGroup.add(box);
      const nav = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: i % 3 === 0 ? 0xff4455 : 0xcfe0ff,
        blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0,
      }));
      nav.scale.set(1.1, 1.1, 1);
      nav.position.set(Math.cos(a) * (discR + 0.35), Math.sin(a) * (discR + 0.35), 0.05);
      nav.userData.ph = i * 1.05;
      rimGroup.add(nav); navLights.push(nav);
      if (i % 3 === 1) {
        const th = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTex, color: 0x9fc4ff,
          blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0,
        }));
        th.scale.set(1.7, 1.7, 1);
        th.position.set(Math.cos(a) * (discR + 0.75), Math.sin(a) * (discR + 0.75), -0.12);
        th.userData.next = 4 + Math.random() * 8;
        th.userData.fire = -1;
        rimGroup.add(th); thrusters.push(th);
      }
    }
    // 中枢散热鳍片
    const finMat = new THREE.MeshStandardMaterial({ color: 0x2b2f38, metalness: 0.6, roughness: 0.6 });
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.5, 0.95), finMat);
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      fin.position.set(Math.cos(a) * 1.0, Math.sin(a) * 1.0, -1.15);
      fin.rotation.z = a;
      mirrorGroup.add(fin);
    }

    // 镜面农夫维护艇（两个微小光点在镜面上巡行）
    // 镜面农夫维护艇：小艇体 + 作业灯
    const pods = [0, 1].map((i) => {
      const p = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.14, 0.12),
        new THREE.MeshStandardMaterial({ color: 0x8f959f, metalness: 0.7, roughness: 0.4 })
      );
      const lamp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: 0xffb05a,
        blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9,
      }));
      lamp.scale.set(0.9, 0.9, 1); lamp.position.z = 0.1;
      p.add(body, lamp);
      p.userData.phase = i * Math.PI;
      p.visible = false;
      mirrorGroup.add(p);
      return p;
    });

    // ============ 依据原著新增的场景细节 ============
    const detailFlames = []; // 背面姿态发动机喷焰
    const stressMarks = [];  // 应力超限点脉冲标记
    const debris = [];       // 微陨石 / 太空垃圾
    const readyOnly = [];    // 仅镜面就绪后显示的细节

    // (1)(2) 背面姿态/形状调整发动机——原著"反射镜的背面…如一座座小黑塔似的调整发动机"，
    //        启动时"这小星球的表面被一柱柱小火苗照亮"
    {
      const nozMat = new THREE.MeshStandardMaterial({ color: 0x12151b, metalness: 0.7, roughness: 0.6 });
      const nozGeo = new THREE.CylinderGeometry(0.05, 0.12, 0.36, 6);
      tiles.forEach((tile, i) => {
        if (tile.userData.ring === 0 || i % 2 === 1) return;
        const noz = new THREE.Mesh(nozGeo, nozMat);
        noz.rotation.x = -Math.PI / 2; // 朝镜面背面 -z
        noz.position.set(tile.userData.fx, tile.userData.fy, -0.22);
        mirrorGroup.add(noz);
        if (i % 12 === 0) {
          const fl = new THREE.Sprite(new THREE.SpriteMaterial({
            map: glowTex, color: 0x9fc4ff,
            blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0,
          }));
          fl.scale.set(1.1, 1.1, 1);
          fl.position.set(tile.userData.fx, tile.userData.fy, -0.58);
          fl.userData.next = 2 + Math.random() * 9;
          fl.userData.fire = -1;
          mirrorGroup.add(fl); detailFlames.push(fl); readyOnly.push(fl);
        }
      });
    }

    // (5) 被陨石击中的破损镜元——原著"修复被陨石破坏的镜面"（裂纹 + 撞击暗斑，平贴镜面）
    {
      const c = document.createElement("canvas"); c.width = c.height = 128;
      const cx = c.getContext("2d"); cx.translate(64, 64);
      cx.strokeStyle = "rgba(210,222,240,0.75)";
      for (let i = 0; i < 11; i++) {
        cx.lineWidth = 0.5 + Math.random() * 1.6; cx.beginPath(); cx.moveTo(0, 0);
        const a = Math.random() * Math.PI * 2, r = 18 + Math.random() * 42;
        cx.lineTo(Math.cos(a) * r, Math.sin(a) * r); cx.stroke();
      }
      cx.beginPath(); cx.arc(0, 0, 9, 0, Math.PI * 2); cx.fillStyle = "rgba(8,10,14,0.92)"; cx.fill();
      const ctex = new THREE.CanvasTexture(c);
      const crackTile = tiles.find((t) => t.userData.ring > 2 && !offline.includes(t) && t !== repairTile);
      if (crackTile) {
        const crack = new THREE.Mesh(
          new THREE.PlaneGeometry(1.7, 1.7),
          new THREE.MeshBasicMaterial({ map: ctex, transparent: true, depthWrite: false })
        );
        crack.position.set(crackTile.userData.fx, crackTile.userData.fy, 0.04);
        mirrorGroup.add(crack); readyOnly.push(crack);
      }
    }

    // (6) 应力超限点——原著"监视和加固应力超限点"：脉冲橙色标记
    {
      const cand = tiles.filter((t) => t.userData.ring >= 3 && t.userData.ring <= 6 && !offline.includes(t));
      for (let i = 0; i < 3 && cand.length; i++) {
        const t = cand[Math.floor(Math.random() * cand.length)];
        const s = new THREE.Sprite(new THREE.SpriteMaterial({
          map: glowTex, color: 0xff7a33,
          blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0,
        }));
        s.scale.set(1.4, 1.4, 1);
        s.position.set(t.userData.fx, t.userData.fy, 0.06);
        s.userData.ph = Math.random() * Math.PI * 2;
        mirrorGroup.add(s); stressMarks.push(s); readyOnly.push(s);
      }
    }

    // (4) 漂浮的微陨石 / 太空垃圾——原著"还有微陨石、太空垃圾和太阳磁暴"（世界坐标缓慢漂移自转）
    {
      const dGeo = new THREE.DodecahedronGeometry(0.06, 0);
      const dMat = new THREE.MeshStandardMaterial({ color: 0x565b64, metalness: 0.6, roughness: 0.7 });
      for (let i = 0; i < 16; i++) {
        const m = new THREE.Mesh(dGeo, dMat);
        m.position.set((Math.random() * 2 - 1) * discR * 1.3, (Math.random() * 2 - 1) * discR * 1.3, (Math.random() * 2 - 1) * 10 + 4);
        m.scale.setScalar(0.5 + Math.random() * 1.6);
        m.userData.vel = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).multiplyScalar(0.12);
        m.userData.spin = (Math.random() * 2 - 1) * 0.6;
        scene.add(m); debris.push(m);
      }
    }

    // (7) 换班航天飞机——原著"航天飞机在那些薄片前像几只小小的蚊子"
    const shuttle = new THREE.Group();
    {
      const sMat = new THREE.MeshStandardMaterial({ color: 0xd0d5de, metalness: 0.5, roughness: 0.45 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.1, 10), sMat);
      body.rotation.z = Math.PI / 2;
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.4, 10), sMat);
      nose.rotation.z = -Math.PI / 2; nose.position.x = 0.75;
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.04, 0.9), sMat);
      wing.position.x = -0.2;
      const eng = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: 0xbcd6ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85,
      }));
      eng.scale.set(0.85, 0.85, 1); eng.position.x = -0.72;
      shuttle.add(body, nose, wing, eng);
      shuttle.position.set(-discR * 1.4, discR * 0.4, 8);
      scene.add(shuttle);
    }

    // 反射光柱（镜面 → 地球）已移除：真空中光束本不可见，且其圆柱几何在近景会形成
    // 一圈亮环/暗弧伪影；改由地表光斑与双层辉光表现"阳光落到暗面"。

    // 光斑：反射光落在黑暗面上 —— 真实 SpotLight 照亮地表 + 双层辉光晕
    const spotL = EARTH_DIR.clone().multiplyScalar(EARTH_DIST - EARTH_R - 1);
    const groundSpot = new THREE.SpotLight(0xfff2cf, 0, 95, 0.3, 0.7, 0);
    groundSpot.position.set(0, 0, 0);
    groundSpot.target.position.copy(earthPos);
    scene.add(groundSpot, groundSpot.target);
    const poolCore = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffe9c4,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0,
    }));
    poolCore.scale.set(13, 13, 1); poolCore.position.copy(spotL);
    scene.add(poolCore);
    const poolHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffd9a6,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0,
    }));
    poolHalo.scale.set(36, 36, 1); poolHalo.position.copy(spotL);
    scene.add(poolHalo);

    // “环形朝霞”曾用一圈透明中心 + 彩色环带的大 Sprite 表现，但环形透明中心在明亮背景上
    // 会呈现为“亮环包暗心”的暗弧伪影（与已移除的光柱同理）。改由地表光斑 + 双层辉光表现，去掉该环。

    // ---------- 额外场景：照亮不同城市 / 镜面行走 ----------
    const UP_Y = new THREE.Vector3(0, 1, 0);
    const defaultSpotDir = EARTH_DIR.clone().negate(); // 次镜点外法线（默认光斑落点方向）
    // 在默认光斑方向处建切平面基，把"城市"表示为夜面上的角度偏移
    const nBase = defaultSpotDir.clone();
    const subMirrorDir = defaultSpotDir.clone(); // 光斑固定的夜面次镜点（世界方向）
    // 真实经纬度 → 地球本体局部方向（与贴图对齐：赤道·本初子午线朝 +X）
    const LON_OFFSET = 0; // 若贴图经度未对齐可微调
    const cityLocalDir = (lat, lon) => {
      const la = THREE.MathUtils.degToRad(lat), lo = THREE.MathUtils.degToRad(lon + LON_OFFSET);
      return new THREE.Vector3(
        Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo)
      ).normalize();
    };
    // 原著中被中国太阳依次照亮的城市/地点，按真实经纬度定位（名称按语言从 I18N 取，见 cityName）
    const CITIES = [
      { lat: 39.9, lon: 116.4 },
      { lat: 31.2, lon: 121.5 },
      { lat: 36.1, lon: 103.8 },
      { lat: 35.7, lon: 139.7 },
      { lat: -3.07, lon: 37.35 },
    ].map((c) => ({ ...c, localDir: cityLocalDir(c.lat, c.lon) }));
    const cityName = (i) => I18N[langRef.current].cities[i]; // 当前语言的城市名
    // 城市投射场景的观察机位（夜面）
    const antiSun = SUN_DIR.clone().negate();
    const nightTan = antiSun.clone().sub(nBase.clone().multiplyScalar(antiSun.dot(nBase))).normalize();
    const cityCamDir = nBase.clone().addScaledVector(nightTan, 0.45).normalize();
    // 镜面行走场景的初始机位：贴近银色平原、低掠角看向前方铺展的镜元（还原原著"镜面农夫巡行/在镜面上漂行"）
    // 用镜面本体的朝向把局部坐标换算到世界坐标（mirrorGroup 位于原点，仅有旋转）
    const mwL2W = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(mirrorGroup.quaternion);
    const mwCenter = mwL2W(6, 0, 0);      // 看向镜面上前方 6 单位处
    const mwCamPos = mwL2W(0.5, 0, 2.4);  // 机位贴近镜面、略高于镜元
    const mwDir = mwCamPos.clone().sub(mwCenter).normalize();
    const mwRad = mwCamPos.distanceTo(mwCenter);
    const mwUp = mwL2W(0, 0, 1).normalize(); // 镜面法线作为"上"，使平原看起来平整

    // 把光斑（着色器方向 + 双层辉光 + 聚光目标）整体移到某外法线方向对应的地表点
    const placeSpot = (dir) => {
      const surf = earthPos.clone().addScaledVector(dir, EARTH_R);
      groundMat.uniforms.uMirrorDir.value.copy(dir);
      poolCore.position.copy(surf);
      poolHalo.position.copy(surf);
      groundSpot.target.position.copy(surf);
    };

    // 场景状态机：orbit（默认轨道）/ cities（照亮城市）/ mirrorwalk（镜面行走）
    const view = { mode: "orbit", t: 0, cityIdx: 0, cityTimer: 99, cityQuat: null };
    const setSceneLabel = (txt) => { if (sceneLabelRef.current) sceneLabelRef.current.textContent = txt; };
    // 计算把某城市（真实经纬度）转到夜面次镜点所需的地球朝向：光斑不动，地球转动把城市送到光斑下
    const _cityV = new THREE.Vector3();
    const computeCityQuat = (city) => {
      _cityV.copy(city.localDir).applyQuaternion(earth.quaternion); // 叠加地球自转量
      return new THREE.Quaternion().setFromUnitVectors(_cityV, subMirrorDir);
    };
    // 由世界方向反解出轨道相机的 theta/phi（配合下方 orbitCenter 使用），使各场景都能用同一套拖拽/缩放
    const setOrbitFromDir = (dir, rad) => {
      const d = dir.clone().normalize();
      const phi = Math.acos(THREE.MathUtils.clamp(d.y, -1, 1));
      const sp = Math.max(1e-4, Math.sin(phi));
      const theta = Math.atan2(d.x / sp, d.z / sp);
      ctrl.theta = ctrl.tTheta = theta;
      ctrl.phi = ctrl.tPhi = phi;
      ctrl.rad = ctrl.tRad = rad;
    };
    apiRef.current.setMode = (m) => {
      view.mode = m; view.t = 0;
      camera.up.set(0, 1, 0);
      if (m === "cities") {
        view.cityIdx = 0; view.cityTimer = 0;
        setSceneLabel(cityName(0));
        view.cityQuat = computeCityQuat(CITIES[0]); // 地球转动，把真实城市送到固定光斑下
        orbitCenter.copy(earthPos);                 // 绕地球观察夜面
        setOrbitFromDir(cityCamDir, 205);
        ctrl.radMin = 135; ctrl.radMax = 340;
        ctrl.userTouched = false;                   // 允许缓慢自转，用户一拖动即接管
      } else if (m === "mirrorwalk") {
        setSceneLabel(I18N[langRef.current].walkLabel);
        earthGroup.rotation.set(0, 0, 0.41);        // 恢复地球自转轴倾角
        orbitCenter.copy(mwCenter);                 // 看向镜面上前方一点，初始为贴近平原的低掠角
        setOrbitFromDir(mwDir, mwRad);
        ctrl.radMin = 2.5; ctrl.radMax = 46;        // 可贴到镜元、也可拉远看整面镜盘
        ctrl.userTouched = false;
      } else {
        setSceneLabel("");
        earthGroup.rotation.set(0, 0, 0.41);        // 恢复地球自转轴倾角
        orbitCenter.copy(LOOK);                     // 默认轨道
        ctrl.theta = ctrl.tTheta = THETA0;
        ctrl.phi = ctrl.tPhi = PHI0;
        ctrl.rad = ctrl.tRad = RAD0;
        ctrl.radMin = 15; ctrl.radMax = 110;
        ctrl.userTouched = true;                    // 回到默认视角，不重放开场推近
      }
    };
    // 语言切换时刷新当前场景标题（城市名 / 镜面行走标题）
    refreshLabelRef.current = () => {
      if (view.mode === "cities") setSceneLabel(cityName(view.cityIdx));
      else if (view.mode === "mirrorwalk") setSceneLabel(I18N[langRef.current].walkLabel);
    };

    // ---------- 相机控制（手写轨道 + 惯性阻尼） ----------
    const THETA0 = -1.86, PHI0 = 1.6, RAD0 = 42;
    const ctrl = {
      theta: THETA0 - 0.85, phi: PHI0 + 0.12, rad: 96,
      tTheta: THETA0, tPhi: PHI0, tRad: RAD0,
      dragging: false, lastX: 0, lastY: 0, pinch: 0, userTouched: false,
      radMin: 15, radMax: 110, // 缩放范围（各场景不同）
    };
    const orbitCenter = LOOK.clone(); // 轨道相机的观察中心（各场景切换）
    const pointers = new Map();
    const el = renderer.domElement;
    const onDown = (e) => {
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      ctrl.dragging = true; ctrl.userTouched = true;
      ctrl.lastX = e.clientX; ctrl.lastY = e.clientY;
      el.setPointerCapture(e.pointerId);
    };
    const onMove = (e) => {
      if (!ctrl.dragging) return;
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (ctrl.pinch > 0) ctrl.tRad = THREE.MathUtils.clamp(ctrl.tRad * (ctrl.pinch / d), ctrl.radMin, ctrl.radMax);
        ctrl.pinch = d;
        return;
      }
      const dx = e.clientX - ctrl.lastX, dy = e.clientY - ctrl.lastY;
      ctrl.lastX = e.clientX; ctrl.lastY = e.clientY;
      ctrl.tTheta -= dx * 0.005;
      ctrl.tPhi = THREE.MathUtils.clamp(ctrl.tPhi - dy * 0.004, 0.25, 2.85);
    };
    const onUp = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) ctrl.pinch = 0;
      if (pointers.size === 0) ctrl.dragging = false;
    };
    const onWheel = (e) => {
      e.preventDefault(); ctrl.userTouched = true;
      ctrl.tRad = THREE.MathUtils.clamp(ctrl.tRad * (1 + e.deltaY * 0.0011), ctrl.radMin, ctrl.radMax);
    };
    // ---------- VR 控制器（摇杆移动 + 快速转向） ----------
    const controllerModelFactory = new XRControllerModelFactory();
    [0, 1].forEach((i) => {
      const grip = renderer.xr.getControllerGrip(i);
      grip.add(controllerModelFactory.createControllerModel(grip));
      rig.add(grip);
    });
    const VR_MOVE_SPEED = 18; // 单位/秒，按场景整体尺度调校
    const VR_DEAD_ZONE = 0.15;
    const VR_TURN_THRESHOLD = 0.6;
    const VR_TURN_ANGLE = Math.PI / 4;
    const turnCooldown = { left: false, right: false };
    const fwd3 = new THREE.Vector3(), right3 = new THREE.Vector3();

    const settleRigToVantage = () => {
      rig.position.set(
        LOOK.x + RAD0 * Math.sin(PHI0) * Math.sin(THETA0),
        LOOK.y + RAD0 * Math.cos(PHI0),
        LOOK.z + RAD0 * Math.sin(PHI0) * Math.cos(THETA0)
      );
      const toLook = new THREE.Vector3().subVectors(LOOK, rig.position);
      rig.rotation.set(0, Math.atan2(toLook.x, toLook.z), 0);
    };
    const onSessionStart = () => settleRigToVantage();
    const onSessionEnd = () => { rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); };
    renderer.xr.addEventListener("sessionstart", onSessionStart);
    renderer.xr.addEventListener("sessionend", onSessionEnd);

    const applyVRLocomotion = (dt) => {
      const session = renderer.xr.getSession();
      if (!session) return;
      for (const src of session.inputSources) {
        const axes = src.gamepad?.axes;
        if (!axes || axes.length < 4) continue;
        if (src.handedness === "left") {
          const ax = Math.abs(axes[2]) > VR_DEAD_ZONE ? axes[2] : 0;
          const ay = Math.abs(axes[3]) > VR_DEAD_ZONE ? axes[3] : 0;
          if (ax || ay) {
            camera.getWorldDirection(fwd3);
            fwd3.y = 0; fwd3.normalize();
            right3.crossVectors(fwd3, camera.up).normalize();
            rig.position.addScaledVector(fwd3, -ay * VR_MOVE_SPEED * dt);
            rig.position.addScaledVector(right3, ax * VR_MOVE_SPEED * dt);
          }
        } else if (src.handedness === "right") {
          const ax = axes[2];
          if (Math.abs(ax) > VR_TURN_THRESHOLD) {
            const dir = ax > 0 ? "right" : "left";
            if (!turnCooldown[dir]) {
              rig.rotation.y -= Math.sign(ax) * VR_TURN_ANGLE;
              turnCooldown[dir] = true;
            }
          } else {
            turnCooldown.left = false; turnCooldown.right = false;
          }
        }
      }
    };

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("wheel", onWheel, { passive: false });

    // ---------- 动画状态 ----------
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let deployT = reduceMotion ? DEPLOY_TOTAL + 5 : -1.0; // 负值 = 展开前停顿
    let calibT = reduceMotion ? CALIB + 1 : -1;           // 校准波计时
    let introT = reduceMotion ? 99 : 0;
    let beamPower = reduceMotion ? 1 : 0; // 光柱/光斑功率（部署完成后升到 1）
    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
    const easeOutBack = (t) => { const c = 1.35; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

    apiRef.current.redeploy = () => { deployT = -0.2; calibT = -1; };

    const clock = new THREE.Clock();
    let frame = 0;

    const animate = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      frame++;

      // —— 多阶段部署序列 ——
      deployT += dt;
      // 阶段一：主桁架伸展 + 外环撑开
      const s1 = easeOutCubic(THREE.MathUtils.clamp(deployT / 2.4, 0, 1));
      for (const pv of trussPivots) pv.scale.y = Math.max(0.02, s1);
      const sRim = easeOutCubic(THREE.MathUtils.clamp((deployT - 1.2) / 1.6, 0, 1));
      rimGroup.scale.set(Math.max(0.08, sRim), Math.max(0.08, sRim), 1);
      // 阶段二：桅杆竖立、天线展开、张力索张紧
      const s2 = easeOutCubic(THREE.MathUtils.clamp((deployT - 2.2) / 1.2, 0, 1));
      mast.scale.y = Math.max(0.02, s2);
      mast.position.z = -0.75 - 1.65 * s2;
      dish.scale.setScalar(Math.max(0.01, s2));
      dish.position.z = -0.8 - 3.35 * s2;
      wireMat.opacity = THREE.MathUtils.clamp((deployT - P3_START) / 0.8, 0, 1) * 0.55;
      // 阶段三：镜膜从折叠堆栈滑出、铰链展平、逐环锁定
      let done = 0;
      for (const tile of tiles) {
        const ud = tile.userData;
        const p = THREE.MathUtils.clamp((deployT - P3_START - ud.delay) / 0.95, 0, 1);
        const e = easeOutCubic(p);
        tile.position.x = ud.px + (ud.fx - ud.px) * e;
        tile.position.y = ud.py + (ud.fy - ud.py) * e;
        tile.position.z = ud.pz * (1 - e);
        const sc = 0.55 + 0.45 * (p < 1 ? easeOutBack(e) : 1);
        tile.scale.set(sc, sc, sc);
        if (p >= 1) {
          // 薄膜微波纹 + 校准波
          let rx = Math.sin(t * 0.85 + ud.ring * 0.75 + ud.ph) * 0.006;
          if (calibT >= 0 && calibT < CALIB) {
            const w = calibT * 3.2 - ud.ring; // 从中心扫向外缘的张紧波前
            rx += Math.exp(-w * w * 1.2) * 0.05;
          }
          tile.rotation.x = ud.baseRx + rx;
          tile.rotation.y = ud.baseRy + Math.cos(t * 0.6 + ud.ph * 1.7) * 0.006;
          done++;
        } else {
          tile.rotation.x = ud.baseRx + (1 - e) * 1.55 * ud.flip;
          tile.rotation.y = ud.baseRy + (1 - e) * 0.6;
        }
      }
      // 阶段四：张紧校准（波纹扫过后反射功率满格）
      const allDone = done === tiles.length;
      if (!allDone) calibT = -1;
      else if (calibT < 0) calibT = 0;
      else calibT += dt;
      const ready = allDone && calibT > CALIB;
      // 故障镜元的电弧闪烁
      const fl = Math.pow(Math.max(0, Math.sin(t * 9.0) * Math.sin(t * 2.3)), 6);
      flickerMat.emissiveIntensity = 0.08 + fl * 1.8;
      const pctAll = Math.round(THREE.MathUtils.clamp(deployT / DEPLOY_TOTAL, 0, 1) * 100);
      if (statusRef.current) {
        const L = I18N[langRef.current];
        let txt;
        if (deployT < 0) txt = L.standby;
        else if (!allDone) {
          if (deployT < 2.4) txt = L.truss(Math.round(THREE.MathUtils.clamp(deployT / 2.4, 0, 1) * 100));
          else if (deployT < P3_START) txt = L.mast;
          else txt = L.film(done, tiles.length);
        } else if (!ready) {
          txt = L.calib(Math.round(THREE.MathUtils.clamp(calibT / CALIB, 0, 1) * 100));
        } else {
          const stTxt = repairState === "TRANSIT" ? L.transit
            : repairState === "REPAIRING" ? L.repairing
            : L.restored;
          const online = repairState === "RESTORED" ? 215 : 214;
          txt = L.ready(online, stTxt);
        }
        statusRef.current.textContent = txt;
      }
      if (barRef.current) barRef.current.style.width = `${ready ? 100 : pctAll}%`;
      beamPower = THREE.MathUtils.lerp(beamPower, ready ? 1 : 0, dt * 1.2);

      // 航行灯频闪
      for (const nav of navLights) {
        nav.material.opacity = Math.pow(Math.max(0, Math.sin(t * 2.4 + nav.userData.ph)), 24) * 0.9;
      }
      // 姿控推进器：间歇性短促喷发
      for (const th of thrusters) {
        th.userData.next -= dt;
        if (th.userData.next <= 0) { th.userData.fire = 0.55; th.userData.next = 5 + Math.random() * 9; }
        if (th.userData.fire > 0) {
          th.userData.fire -= dt;
          th.material.opacity = Math.max(0, th.userData.fire / 0.55) * 0.8;
        } else th.material.opacity = 0;
      }
      dish.rotation.z += dt * 0.06;

      // —— 新增细节动画 ——
      // (1)(2) 背面姿态发动机间歇喷焰
      for (const fl of detailFlames) {
        fl.userData.next -= dt;
        if (fl.userData.next <= 0) { fl.userData.fire = 0.5; fl.userData.next = 3 + Math.random() * 10; }
        if (fl.userData.fire > 0) { fl.userData.fire -= dt; fl.material.opacity = Math.max(0, fl.userData.fire / 0.5) * 0.9; }
        else fl.material.opacity = 0;
      }
      // (6) 应力超限点脉冲
      for (const s of stressMarks) {
        s.material.opacity = (0.3 + 0.7 * Math.pow(Math.max(0, Math.sin(t * 1.6 + s.userData.ph)), 3)) * 0.7;
      }
      // (4) 微陨石 / 太空垃圾漂移自转
      for (const m of debris) {
        m.position.addScaledVector(m.userData.vel, dt);
        m.rotation.x += m.userData.spin * dt; m.rotation.y += m.userData.spin * 0.7 * dt;
        if (m.position.length() > discR * 1.6 + 10) m.position.multiplyScalar(-0.9); // 漂远后从对侧回来
      }
      // (7) 换班航天飞机缓慢掠过镜面前方（机首朝 +x 即行进方向）
      shuttle.position.x += dt * 0.9;
      shuttle.position.z -= dt * 0.12;
      if (shuttle.position.x > discR * 1.5) {
        shuttle.position.set(-discR * 1.5, (Math.random() * 2 - 1) * discR * 0.5, 5 + Math.random() * 7);
      }
      // 一号艇巡行镜面
      for (const o of readyOnly) o.visible = ready; // 诗句/裂纹/应力点/喷焰仅就绪后显示
      pods[0].visible = ready;
      {
        const a = t * 0.1 + pods[0].userData.phase;
        const rr = discR * (0.45 + 0.35 * Math.sin(t * 0.05));
        pods[0].position.set(Math.cos(a) * rr, Math.sin(a) * rr, 0.32);
      }
      // 二号艇：故障检修循环
      pods[1].visible = ready;
      if (ready) {
        const tp = repairTile.position;
        if (repairState === "TRANSIT") {
          const dx2 = tp.x - pods[1].position.x, dy2 = tp.y - pods[1].position.y;
          const d = Math.hypot(dx2, dy2) || 0.001;
          if (d < 0.45) {
            repairState = "REPAIRING"; repairTimer = 12 + Math.random() * 6;
          } else {
            pods[1].position.x += (dx2 / d) * dt * 2.2;
            pods[1].position.y += (dy2 / d) * dt * 2.2;
            pods[1].position.z = 0.38;
          }
        } else if (repairState === "REPAIRING") {
          pods[1].position.set(tp.x + Math.sin(t * 0.7) * 0.35, tp.y + Math.cos(t * 0.5) * 0.35, 0.38);
          // 焊接火花 + 作业照明在镜面上投下光斑
          const sp = Math.random() < 0.45 ? Math.random() : 0;
          sparkSpr.position.set(tp.x, tp.y, 0.16);
          sparkSpr.material.opacity = sp * 0.9;
          sparkSpr.scale.set(0.5 + sp * 0.5, 0.5 + sp * 0.5, 1);
          sparkLight.position.set(tp.x, tp.y, 0.6);
          sparkLight.intensity = sp * 2.6;
          repairTimer -= dt;
          if (repairTimer <= 0) {
            repairTile.userData.front.material = tileMat; // 镜元恢复
            flashSpr.position.set(tp.x, tp.y, 0.2);
            flashSpr.material.opacity = 1;
            sparkSpr.material.opacity = 0; sparkLight.intensity = 0;
            repairState = "RESTORED"; repairTimer = 9 + Math.random() * 7;
          }
        } else {
          // RESTORED：向中枢返航漂移，等待下一次故障
          pods[1].position.x -= pods[1].position.x * dt * 0.25;
          pods[1].position.y -= pods[1].position.y * dt * 0.25;
          repairTimer -= dt;
          if (repairTimer <= 0) {
            let next = null;
            while (!next) {
              const c = tiles[(Math.random() * tiles.length) | 0];
              if (c.userData.ring > 1 && c !== offline[0] && c !== offline[1] && c !== repairTile) next = c;
            }
            repairTile = next;
            repairTile.userData.front.material = flickerMat; // 新镜元故障
            repairState = "TRANSIT";
          }
        }
      } else {
        sparkSpr.material.opacity = 0; sparkLight.intensity = 0;
      }
      flashSpr.material.opacity = Math.max(0, flashSpr.material.opacity - dt * 1.4);

      // 地球自转 + 云层漂移（照亮城市场景中冻结自转，改由地球转动把城市对准光斑）
      if (view.mode !== "cities") {
        earth.rotation.y += dt * 0.008;
        cloudMesh.rotation.y += dt * 0.011;
      }

      // —— 光斑始终固定在夜面次镜点；照亮城市场景里转动地球把真实城市送到光斑下 ——
      if (view.mode === "cities") {
        view.cityTimer += dt;
        if (view.cityTimer > 4.8) {
          view.cityTimer = 0;
          view.cityIdx = (view.cityIdx + 1) % CITIES.length;
          setSceneLabel(cityName(view.cityIdx));
          view.cityQuat = computeCityQuat(CITIES[view.cityIdx]);
        }
        if (view.cityQuat) earthGroup.quaternion.slerp(view.cityQuat, 1 - Math.pow(0.04, dt));
      }
      placeSpot(defaultSpotDir);

      // —— 相机：VR 用头显；其余所有场景统一走"手写轨道"控制（拖拽旋转 + 滚轮/双指缩放）——
      // 各场景只是绕不同的中心（orbitCenter）、以不同的初始机位与缩放范围，交互方式一致。
      if (renderer.xr.isPresenting) {
        applyVRLocomotion(dt);
      } else {
        // 镜面行走用镜面法线作"上"，使银色平原看起来平整；其余场景用世界 Y
        if (view.mode === "mirrorwalk") camera.up.copy(mwUp); else camera.up.set(0, 1, 0);
        if (view.mode === "orbit" && !ctrl.userTouched && introT < 1) {
          // 默认轨道首次加载：开场推近
          introT = Math.min(1, introT + dt / 8.5);
          const e = easeOutCubic(introT);
          ctrl.tRad = THREE.MathUtils.lerp(96, RAD0, e);
          ctrl.tTheta = THREE.MathUtils.lerp(THETA0 - 0.85, THETA0, e);
          ctrl.tPhi = THREE.MathUtils.lerp(PHI0 + 0.12, PHI0, e);
        } else if (!ctrl.dragging) {
          ctrl.tTheta += dt * 0.008; // 未拖动时缓慢自转（各场景一致）
        }
        const k = 1 - Math.pow(0.0018, dt);
        ctrl.theta += (ctrl.tTheta - ctrl.theta) * k;
        ctrl.phi += (ctrl.tPhi - ctrl.phi) * k;
        ctrl.rad += (ctrl.tRad - ctrl.rad) * k;
        const c = orbitCenter;
        camera.position.set(
          c.x + ctrl.rad * Math.sin(ctrl.phi) * Math.sin(ctrl.theta),
          c.y + ctrl.rad * Math.cos(ctrl.phi),
          c.z + ctrl.rad * Math.sin(ctrl.phi) * Math.cos(ctrl.theta)
        );
        camera.lookAt(c);
      }

      // 光斑随光柱功率同步点亮
      const bw = beamPower;
      groundSpot.intensity = bw * 3.6;
      poolCore.material.opacity = bw * 0.06;
      poolHalo.material.opacity = bw * 0.04;
      groundMat.uniforms.uMirrorStrength.value = bw;

      // 环境反射：隔帧更新 CubeCamera（更新时隐藏镜面自身，避免自反射）
      if (frame % 2 === 0) {
        mirrorGroup.visible = false;
        cubeCam.update(renderer, scene);
        mirrorGroup.visible = true;
      }

      // VR 中跳过 EffectComposer（r0.128 的 UnrealBloomPass 不支持立体渲染）
      if (renderer.xr.isPresenting) renderer.render(scene, camera);
      else composer.render();
    };
    renderer.setAnimationLoop(animate);

    const onResize = () => {
      const w = mount.clientWidth, h = mount.clientHeight;
      camera.aspect = w / h; camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    return () => {
      disposed = true;
      renderer.setAnimationLoop(null);
      renderer.xr.removeEventListener("sessionstart", onSessionStart);
      renderer.xr.removeEventListener("sessionend", onSessionEnd);
      vrButton.remove();
      window.removeEventListener("resize", onResize);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("wheel", onWheel);
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, []);

  const serif = '"Songti SC","STSong","Noto Serif SC","SimSun",serif';
  const mono = 'ui-monospace,"SF Mono",Menlo,Consolas,monospace';

  return (
    <div style={{ position: "fixed", inset: 0, background: "#000", overflow: "hidden", userSelect: "none" }}>
      {/* 背景音乐播放器：移到屏幕外，不可见，仅由“星海之声”开关驱动 */}
      <iframe
        ref={ytRef}
        title="bgm"
        src="about:blank"
        allow="autoplay; encrypted-media"
        style={{ position: "fixed", left: "-10000px", top: 0, width: 320, height: 180, border: 0, pointerEvents: "none" }}
      />
      <div ref={mountRef} style={{ position: "absolute", inset: 0, cursor: "grab" }} />

      {/* 宽银幕黑边 */}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: "5vh", background: "#000", pointerEvents: "none", zIndex: 3 }} />
      <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: "5vh", background: "#000", pointerEvents: "none", zIndex: 3 }} />
      {/* 暗角 */}
      <div style={{
        position: "absolute", inset: 0, pointerEvents: "none", zIndex: 2,
        background: "radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.42) 100%)",
      }} />

      {/* 片名 */}
      <div style={{ position: "absolute", top: "9vh", left: "5vw", zIndex: 4, pointerEvents: "none", color: "#e8edf7", ...uiFade }}>
        <div style={{ fontFamily: t.titleFamily, fontSize: "clamp(30px,4.2vw,52px)", letterSpacing: lang === "zh" ? "0.38em" : "0.14em", fontWeight: 400, textShadow: "0 0 24px rgba(120,170,255,0.35)" }}>
          {t.title}
        </div>
        <div style={{ fontFamily: mono, fontSize: 11, letterSpacing: "0.28em", marginTop: 10, color: "rgba(200,215,240,0.55)" }}>
          {t.subtitle}
        </div>
        {/* 技术读数（原著数据：三万六千公里同步轨道、三万平方公里反射面、六十名镜面农夫） */}
        <div style={{ fontFamily: mono, fontSize: 10, letterSpacing: "0.2em", marginTop: 8, color: "rgba(150,170,205,0.5)" }}>
          {t.hud}
        </div>
      </div>

      {/* 状态读数 */}
      <div style={{ position: "absolute", bottom: "8.5vh", left: "5vw", zIndex: 4, pointerEvents: "none", ...uiFade }}>
        <div ref={statusRef} style={{ fontFamily: mono, fontSize: 12, letterSpacing: "0.16em", color: "rgba(215,228,250,0.85)" }}>
          {t.standby}
        </div>
        <div style={{ width: 200, height: 1, background: "rgba(255,255,255,0.14)", marginTop: 10 }}>
          <div ref={barRef} style={{ width: "0%", height: "100%", background: "rgba(255,225,170,0.85)", transition: "width .2s linear" }} />
        </div>
        <div style={{ fontFamily: mono, fontSize: 10, letterSpacing: "0.2em", marginTop: 10, color: "rgba(180,195,220,0.4)" }}>
          {t.hint}
        </div>
      </div>

      {/* 场景标题（照亮城市 / 镜面行走时显示） */}
      <div ref={sceneLabelRef} style={{
        position: "absolute", top: "19vh", left: 0, right: 0, textAlign: "center",
        zIndex: 4, pointerEvents: "none", fontFamily: serif,
        fontSize: "clamp(15px,2.3vw,26px)", letterSpacing: "0.28em",
        color: "rgba(232,241,255,0.92)", textShadow: "0 0 22px rgba(120,170,255,0.45)",
        ...uiFade,
      }} />

      {/* 场景切换 + 重新展开 */}
      {(() => {
        const baseBtn = {
          fontFamily: mono, fontSize: 12, letterSpacing: "0.24em",
          color: "rgba(225,235,252,0.9)", padding: "10px 20px",
          cursor: "pointer", backdropFilter: "blur(4px)",
          whiteSpace: "nowrap", transition: "background .18s",
        };
        const bg = (on) => (on ? "rgba(70,110,170,0.5)" : "rgba(10,14,22,0.45)");
        const bd = (on) => (on ? "1px solid rgba(150,190,255,0.6)" : "1px solid rgba(255,255,255,0.22)");
        const toggle = (m) => {
          const next = scene === m ? "orbit" : m;
          setScene(next);
          apiRef.current.setMode(next);
        };
        const mkScene = (label, m) => (
          <button
            onClick={() => toggle(m)}
            style={{ ...baseBtn, background: bg(scene === m), border: bd(scene === m) }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(60,80,120,0.55)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = bg(scene === m))}
          >
            {label}
          </button>
        );
        return (
          <div style={{
            position: "absolute", bottom: "8.5vh", right: "5vw", zIndex: 5,
            display: "flex", flexDirection: "column", alignItems: "stretch", gap: 10, textAlign: "center",
            ...uiFade, pointerEvents: uiVisible ? "auto" : "none",
          }}>
            {mkScene(t.btnCities, "cities")}
            {mkScene(t.btnWalk, "mirrorwalk")}
            <button
              onClick={() => { setScene("orbit"); apiRef.current.setMode("orbit"); apiRef.current.redeploy(); }}
              style={{ ...baseBtn, background: bg(false), border: bd(false) }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(60,80,120,0.55)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = bg(false))}
            >
              {t.btnDeploy}
            </button>
          </div>
        );
      })()}

      {/* 背景音乐 + 语言开关（右上角） */}
      {(() => {
        const topBtn = (extra) => ({
          fontFamily: mono, fontSize: 12, letterSpacing: "0.2em",
          color: "rgba(225,235,252,0.9)", padding: "9px 16px", cursor: "pointer",
          backdropFilter: "blur(4px)", whiteSpace: "nowrap", transition: "background .18s",
          ...extra,
        });
        const off = { background: "rgba(10,14,22,0.45)", border: "1px solid rgba(255,255,255,0.22)" };
        const active = { background: "rgba(70,110,170,0.5)", border: "1px solid rgba(150,190,255,0.6)" };
        return (
          <div style={{ position: "absolute", top: "7vh", right: "5vw", zIndex: 5, display: "flex", gap: 10, ...uiFade, pointerEvents: uiVisible ? "auto" : "none" }}>
            <button
              onClick={toggleAudio}
              style={topBtn(audioOn ? active : off)}
              onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(60,80,120,0.55)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = (audioOn ? active : off).background)}
            >
              {`♪ ${t.music} · ${audioOn ? t.on : t.off}`}
            </button>
            <button
              onClick={() => setLang((p) => (p === "zh" ? "en" : "zh"))}
              style={topBtn(off)}
              onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(60,80,120,0.55)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = off.background)}
            >
              {t.langBtn}
            </button>
          </div>
        );
      })()}
    </div>
  );
}
