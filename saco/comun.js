// Parte común de los dos modos (saco libre y versus): gimnasio, ring, luces, polvo, chispas, sonido y carga de modelos.
// Cada modo (juego.js, versus.js) importa de aquí y monta encima lo suyo.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const aviso = document.getElementById('aviso');
const fallo = msg => { aviso.textContent = msg; aviso.hidden = false; };
addEventListener('error', e => fallo('Error: ' + e.message));
addEventListener('unhandledrejection', e => fallo('Error: ' + (e.reason && e.reason.message || e.reason)));
const DATOS = await fetch('modelos/acciones.json').then(r => { if (!r.ok) throw new Error(`acciones.json (${r.status})`); return r.json(); });
const FPS = DATOS.fps;
const VEL_ANIM = 1.35;        // los golpes van algo más rápido que en Aprende
const VEL_ESQUIVA = 2.1;      // esquivas, ruedas y flexión, rápidas: si no, no esquivan nada
const ESQUIVAS = ['esquiva_izq', 'esquiva_der', 'rueda_izq', 'rueda_der', 'flexion'];
const PASOS = ['paso_adelante', 'paso_atras', 'paso_lateral_izq', 'paso_lateral_der'];
// pies al estilo Hajime no Ippo: se anda mientras se pide (con aceleración y frenada), siempre de cara al saco, rodeándolo
// con los laterales; los cuatro pasos de la app se reproducen sin avance propio (en el sitio) y se mezclan según hacia
// dónde va el boxeador, al ritmo que pide su velocidad. Parado, ballesteo.
const VEL_ADELANTE = 1.05, VEL_LADO = 0.95, VEL_ATRAS = 0.85;   // m/s con la tecla o la palanca a tope
const ACEL = 9, FRENO = 13;                                       // 1/s: cómo de rápido se llega a esa velocidad y se para
const T_CICLO_MIN = 0.34, T_CICLO_MAX = 0.9;                       // s por paso completo (pie delantero y arrastre)
const DASH_VEL = 4.5, DASH_T = 0.24;                               // paso rápido (doble toque): impulso y lo que dura
const R_SACO = 0.19, ALTO_SACO = 1.1, CADENA = 1.05, PIVOTE_Y = 2.95;
const R_GUANTE = 0.085;
// ring: el boxeador pisa la lona (y = 0) y no sale de las cuerdas (cuadrado de lado 2·RING); alrededor, un gimnasio
// viejo pintado en un telón a R_TELON metros, que es solo imagen: no se pisa ni se atraviesa
const RING = 2.9, BORDE = RING + 0.45, H_RING = 0.9, R_JUG = 0.4, LIM = RING - R_JUG, R_TELON = 12, ALTO_TELON = 10;

// golpes: fuerza relativa y si sube (ganchos)
const GOLPES = {
  jab: [0.9, 'Jab'], recto: [1.3, 'Recto'], crochet_adelantado: [1.5, 'Crochet'], crochet_trasero: [1.7, 'Crochet'],
  gancho_adelantado: [1.4, 'Gancho'], gancho_trasero: [1.6, 'Gancho'],
  jab_cuerpo: [0.9, 'Jab al cuerpo'], recto_cuerpo: [1.3, 'Recto al cuerpo'],
  crochet_adelantado_cuerpo: [1.5, 'Crochet al cuerpo'], crochet_trasero_cuerpo: [1.7, 'Crochet al cuerpo'],
  gancho_adelantado_cuerpo: [1.4, 'Gancho al cuerpo'], gancho_trasero_cuerpo: [1.6, 'Gancho al cuerpo'],
};
const TECLAS = { KeyJ: 'jab', KeyK: 'recto', KeyU: 'crochet_adelantado', KeyI: 'crochet_trasero', KeyN: 'gancho_adelantado',
  KeyM: 'gancho_trasero', KeyE: 'bloqueo_cerrado', KeyL: 'parada', KeyQ: 'ballesteo', KeyH: 'saludo' };
// esquiva «de gatillo»: con Espacio (o el botón Esquiva) pulsado, la dirección no anda: esquiva hacia ese lado, abajo se agacha
// (flexión) y abajo + lado es la rueda. Mientras se mantiene, la esquiva se queda en su punto
const DIRS = { KeyW: [1, 0], ArrowUp: [1, 0], KeyS: [-1, 0], ArrowDown: [-1, 0], KeyD: [0, 1], ArrowRight: [0, 1], KeyA: [0, -1], ArrowLeft: [0, -1] };
function bajo(n) { return GOLPES[n + '_cuerpo'] ? n + '_cuerpo' : n; }
const sinMov = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ------------------------------------------------------------------ escena
const lienzo = document.getElementById('escena');
const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0e0c0b);
scene.fog = new THREE.Fog(0x0e0c0b, 10, 32);
const camera = new THREE.PerspectiveCamera(48, 1, 0.05, 60);

// luz: un relleno cálido muy suave, una luz alta que da las sombras y dos lámparas industriales colgadas sobre el ring
scene.add(new THREE.HemisphereLight(0xffe7c8, 0x2a2018, 0.55));
const sol = new THREE.DirectionalLight(0xffe3bd, 1.9);
sol.position.set(1.2, 7, 1.8);
sol.castShadow = true;
sol.shadow.mapSize.set(4096, 4096);
Object.assign(sol.shadow.camera, { left: -4.6, right: 4.6, top: 4.6, bottom: -4.6, near: 1, far: 16 });
sol.shadow.bias = -0.0005;
scene.add(sol);

// ------------------------------------------------------------------ texturas pintadas (canvas): todo procedural, sin imágenes de fuera
const rnd = (() => { let s = 7741; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();   // fijo: el gimnasio sale siempre igual
const lienzoTex = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
function texturaDe(c, rep) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return t;
}
function mancha(g, x, y, r, color) {   // borrón suave
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
}
function granoLienzo(g, w, h, n, a) {
  for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${rnd() * a})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); }
}

// lona del ring: crudo gastado, más sucia en el centro y en las esquinas, con el círculo central desvaído y marcas de pies
function texturaLona() {
  const N = 1024, [c, g] = lienzoTex(N, N), m = N / (BORDE * 2), cx = N / 2;
  g.fillStyle = '#7d858a'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 90; i++) mancha(g, rnd() * N, rnd() * N, 30 + rnd() * 120, `rgba(${rnd() < 0.7 ? '40,34,28' : '190,195,195'},${0.05 + rnd() * 0.09})`);
  mancha(g, cx, cx, RING * m * 0.9, 'rgba(45,38,30,.28)');                              // el centro, pisado mil veces
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) mancha(g, cx + sx * RING * m * 0.85, cx + sy * RING * m * 0.85, 90, 'rgba(70,50,30,.22)');
  g.strokeStyle = 'rgba(160,40,30,.28)'; g.lineWidth = 10;                                // círculo central desvaído
  g.beginPath(); g.arc(cx, cx, 0.95 * m, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 3; g.beginPath(); g.arc(cx, cx, 1.08 * m, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 260; i++) {                                                          // rozaduras de las zapatillas
    const x = cx + (rnd() - 0.5) * RING * 2 * m, y = cx + (rnd() - 0.5) * RING * 2 * m, l = 6 + rnd() * 26, a = rnd() * Math.PI;
    g.strokeStyle = `rgba(${rnd() < 0.6 ? '25,22,18' : '200,200,195'},${0.05 + rnd() * 0.1})`; g.lineWidth = 1 + rnd() * 3;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 0.6) * l * 0.6, y + Math.sin(a + 0.6) * l * 0.6, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  // la franja de fuera de las cuerdas, más oscura, con la costura de la lona
  const fuera = (BORDE - RING) * m;
  g.fillStyle = 'rgba(40,30,22,.35)';
  g.fillRect(0, 0, N, fuera); g.fillRect(0, N - fuera, N, fuera); g.fillRect(0, 0, fuera, N); g.fillRect(N - fuera, 0, fuera, N);
  g.strokeStyle = 'rgba(60,45,30,.5)'; g.setLineDash([6, 5]); g.lineWidth = 2; g.strokeRect(fuera * 0.5, fuera * 0.5, N - fuera, N - fuera); g.setLineDash([]);
  granoLienzo(g, N, N, 26000, 0.07);
  return texturaDe(c);
}

// tarima de madera vieja alrededor del ring
function texturaMadera() {
  const N = 1024, [c, g] = lienzoTex(N, N), tabla = N / 32;   // 32 tablas en 4 m: 12,5 cm
  for (let i = 0; i < 32; i++) {
    let y = 0;
    while (y < N) {
      const largo = N * (0.25 + rnd() * 0.5), tono = 60 + rnd() * 28;
      g.fillStyle = `rgb(${tono + 30},${tono + 6},${tono - 22})`; g.fillRect(i * tabla, y, tabla, largo);
      for (let k = 0; k < 14; k++) {   // vetas
        g.strokeStyle = `rgba(40,22,10,${0.08 + rnd() * 0.12})`; g.lineWidth = 0.6 + rnd();
        const x = i * tabla + rnd() * tabla; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + (rnd() - 0.5) * 6, y + largo * 0.3, x + (rnd() - 0.5) * 6, y + largo * 0.6, x + (rnd() - 0.5) * 4, y + largo); g.stroke();
      }
      g.fillStyle = 'rgba(15,8,4,.75)'; g.fillRect(i * tabla, y, tabla, 2);   // junta de testa
      y += largo;
    }
    g.fillStyle = 'rgba(15,8,4,.8)'; g.fillRect(i * tabla, 0, 1.5, N);       // junta entre tablas
  }
  for (let i = 0; i < 40; i++) mancha(g, rnd() * N, rnd() * N, 40 + rnd() * 140, `rgba(${rnd() < 0.5 ? '0,0,0' : '200,170,120'},${0.05 + rnd() * 0.07})`);
  granoLienzo(g, N, N, 16000, 0.08);
  return texturaDe(c, [R_TELON / 2, R_TELON / 2]);
}

// faldón del ring: tela granate con pliegues verticales
function texturaFaldon() {
  const [c, g] = lienzoTex(512, 128);
  const gr = g.createLinearGradient(0, 0, 512, 0);
  for (let i = 0; i <= 16; i++) gr.addColorStop(i / 16, i % 2 ? '#4a1513' : '#5e1c18');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 128);
  const v = g.createLinearGradient(0, 0, 0, 128); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.45)');
  g.fillStyle = v; g.fillRect(0, 0, 512, 128);
  granoLienzo(g, 512, 128, 3000, 0.08);
  return texturaDe(c, [4, 1]);
}

// el telón: un gimnasio viejo pintado alrededor, a 12 m. Es solo una imagen (no se pisa ni se atraviesa).
// x = metros a lo largo de la vuelta (0 … 2π·R_TELON), y = metros sobre el suelo del gimnasio (0 … ALTO_TELON)
function texturaGimnasio() {
  const W = 4096, H = 1024, C = 2 * Math.PI * R_TELON, sx = W / C, sy = H / ALTO_TELON;
  const [c, g] = lienzoTex(W, H);
  const X = x => x * sx, Y = y => H - y * sy;
  const rect = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(X(x), Y(y + h), w * sx, h * sy); };
  const TECHO = 6.2, ZOC = 1.25;

  // techo: oscuro, con cerchas de acero y correas
  const gt = g.createLinearGradient(0, 0, 0, Y(TECHO)); gt.addColorStop(0, '#080706'); gt.addColorStop(1, '#17120f');
  g.fillStyle = gt; g.fillRect(0, 0, W, Y(TECHO));
  g.strokeStyle = 'rgba(70,58,48,.55)'; g.lineWidth = 3;
  for (let x = 0; x < C; x += 3.2) {
    g.beginPath(); g.moveTo(X(x), Y(TECHO + 0.15)); g.lineTo(X(x + 1.6), Y(TECHO + 1.3)); g.lineTo(X(x + 3.2), Y(TECHO + 0.15)); g.stroke();
  }
  rect(0, TECHO + 0.1, C, 0.12, 'rgba(60,50,42,.8)'); rect(0, TECHO + 1.3, C, 0.1, 'rgba(50,42,36,.7)');

  // ladrillo
  const bw = 0.24, bh = 0.075;
  for (let f = 0, y = ZOC; y < TECHO; f++, y += bh) {
    for (let x = (f % 2) * bw / 2 - bw; x < C; x += bw) {
      const t = 70 + rnd() * 34;
      g.fillStyle = `rgb(${t + 40},${t * 0.62 + 8},${t * 0.48})`;
      g.fillRect(X(x) + 1, Y(y + bh) + 1, bw * sx - 1.5, bh * sy - 1.5);
    }
  }
  g.fillStyle = 'rgba(40,30,24,.35)';   // la llaga se ve más oscura
  for (let y = ZOC; y < TECHO; y += bh) g.fillRect(0, Y(y) - 1, W, 1.2);

  // pintura crema vieja sobre el ladrillo, desconchada a trozos
  const [cp, gp] = lienzoTex(W, H);
  gp.fillStyle = '#8f826b'; gp.fillRect(0, Y(TECHO), W, (TECHO - ZOC) * sy);
  for (let i = 0; i < 160; i++) mancha(gp, rnd() * W, Y(ZOC + rnd() * (TECHO - ZOC)), 20 + rnd() * 90, `rgba(${rnd() < 0.6 ? '60,48,36' : '220,205,175'},${0.08 + rnd() * 0.12})`);
  gp.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 230; i++) {   // desconchones: grupos de manchas irregulares
    const cx0 = rnd() * W, cy0 = Y(ZOC + 0.4 + rnd() * (TECHO - ZOC - 0.6)), r0 = 18 + rnd() * 60;
    for (let k = 0; k < 9; k++) {
      gp.beginPath(); gp.ellipse(cx0 + (rnd() - 0.5) * r0 * 1.6, cy0 + (rnd() - 0.5) * r0, r0 * (0.3 + rnd() * 0.5), r0 * (0.2 + rnd() * 0.4), rnd() * 3, 0, Math.PI * 2); gp.fill();
    }
  }
  gp.globalCompositeOperation = 'source-over';
  g.drawImage(cp, 0, 0);

  // zócalo verde oscuro de gimnasio antiguo, con su moldura y rozaduras
  rect(0, 0, C, ZOC, '#2c4237');
  for (let i = 0; i < 900; i++) {
    g.strokeStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '170,190,170'},${0.05 + rnd() * 0.1})`; g.lineWidth = 1;
    const x = rnd() * W, y = Y(rnd() * ZOC); g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 30, y + (rnd() - 0.5) * 6); g.stroke();
  }
  rect(0, ZOC - 0.02, C, 0.07, '#1b2721');
  rect(0, 0, C, 0.12, '#1a1512');

  const HUECO = C / 8;   // 8 tramos: columna en cada 0 + k·HUECO y ventana en el centro del tramo
  // ventanales industriales con luz de tarde
  for (let k = 0; k < 8; k++) {
    const x0 = k * HUECO + HUECO / 2 - 1.25, w = 2.5, y0 = 2.5, h = 3.1;
    mancha(g, X(x0 + w / 2), Y(y0 + h / 2), 330, 'rgba(255,205,140,.22)');
    const vid = g.createLinearGradient(0, Y(y0 + h), 0, Y(y0)); vid.addColorStop(0, '#f6dfb0'); vid.addColorStop(1, '#c79a63');
    g.fillStyle = vid; g.fillRect(X(x0), Y(y0 + h), w * sx, h * sy);
    const cols = 5, filas = 7;
    for (let i = 0; i < cols; i++) for (let j = 0; j < filas; j++) {
      if (rnd() < 0.22) { g.fillStyle = `rgba(60,48,36,${0.35 + rnd() * 0.45})`; g.fillRect(X(x0 + i * w / cols), Y(y0 + (j + 1) * h / filas), w / cols * sx, h / filas * sy); }
      else if (rnd() < 0.15) { g.fillStyle = 'rgba(255,240,210,.35)'; g.fillRect(X(x0 + i * w / cols), Y(y0 + (j + 1) * h / filas), w / cols * sx, h / filas * sy); }
    }
    g.fillStyle = '#231d18';
    for (let i = 0; i <= cols; i++) g.fillRect(X(x0 + i * w / cols) - 2, Y(y0 + h), 4, h * sy);
    for (let j = 0; j <= filas; j++) g.fillRect(X(x0), Y(y0 + j * h / filas) - 2, w * sx, 4);
    rect(x0 - 0.12, y0 - 0.14, w + 0.24, 0.14, '#5a4d40');   // alféizar
    for (let s = 0; s < 4; s++) {   // churretes de humedad bajo la ventana
      const xs = x0 + rnd() * w, l = 0.6 + rnd() * 1.4, gr = g.createLinearGradient(0, Y(y0), 0, Y(y0 - l));
      gr.addColorStop(0, 'rgba(50,38,28,.35)'); gr.addColorStop(1, 'rgba(50,38,28,0)');
      g.fillStyle = gr; g.fillRect(X(xs), Y(y0), (0.1 + rnd() * 0.25) * sx, l * sy);
    }
    // radiador viejo bajo la ventana
    const rx = x0 + 0.5, rw = 1.5;
    rect(rx, 0.22, rw, 0.75, '#5e6a62');
    for (let e = 0; e < 18; e++) rect(rx + e * rw / 18 + 0.01, 0.24, rw / 18 - 0.025, 0.71, e % 2 ? '#6f7c73' : '#55605a');
  }
  // columnas de fundición y tubería corrida
  for (let k = 0; k < 8; k++) {
    const x = k * HUECO;
    rect(x - 0.2, 0, 0.4, TECHO, '#221d1a'); rect(x - 0.06, 0, 0.07, TECHO, 'rgba(255,230,200,.08)');
    rect(x - 0.3, TECHO - 0.25, 0.6, 0.25, '#2a2420'); rect(x - 0.28, 0, 0.56, 0.3, '#2a2420');
  }
  rect(0, 5.55, C, 0.12, '#3a3632'); rect(0, 5.63, C, 0.025, 'rgba(255,240,220,.15)');
  for (let x = 1; x < C; x += 2.4) rect(x, 5.5, 0.05, 0.22, '#2a2622');

  // lo que hay apoyado en las paredes (pintado: no se puede ir hasta allí)
  const sombraSuelo = (x, w) => { g.save(); g.scale(1, 0.18); mancha(g, X(x), Y(0.05) / 0.18, w * sx * 0.7, 'rgba(0,0,0,.5)'); g.restore(); };
  function sacoColgado(x, col, alto) {
    const top = 2.45 + alto, w = 0.38, h = 1.1;
    g.strokeStyle = 'rgba(150,150,150,.6)'; g.lineWidth = 2; g.setLineDash([3, 2]);
    for (const dx of [-0.12, 0.12]) { g.beginPath(); g.moveTo(X(x), Y(5.5)); g.lineTo(X(x + dx), Y(top)); g.stroke(); }
    g.setLineDash([]);
    const gr = g.createLinearGradient(X(x - w / 2), 0, X(x + w / 2), 0);
    gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(0.35, col); gr.addColorStop(0.65, col); gr.addColorStop(1, 'rgba(0,0,0,.7)');
    g.fillStyle = gr; g.beginPath(); g.roundRect(X(x - w / 2), Y(top), w * sx, h * sy, 10); g.fill();
    rect(x - w / 2, top - 0.12, w, 0.08, 'rgba(20,16,14,.8)'); rect(x - w / 2, top - h + 0.04, w, 0.08, 'rgba(20,16,14,.8)');
    sombraSuelo(x, 0.6);
  }
  sacoColgado(HUECO * 1.5 + 1.8, '#5a1714', 0); sacoColgado(HUECO * 1.5 + 3.2, '#2b2624', 0.1);
  sacoColgado(HUECO * 4.5 + 2.0, '#6b3a22', 0); sacoColgado(HUECO * 6.5 - 2.2, '#4d1512', 0.05);
  // taquillas metálicas
  for (let i = 0; i < 9; i++) {
    const x = HUECO * 1 + 1.2 + i * 0.42, t = 70 + rnd() * 12;
    rect(x, 0.12, 0.4, 1.85, `rgb(${t - 18},${t + 2},${t - 10})`);
    for (let r = 0; r < 4; r++) rect(x + 0.08, 1.6 - r * 0.05, 0.24, 0.02, 'rgba(0,0,0,.45)');
    rect(x + 0.31, 1.0, 0.03, 0.12, '#9a9a90'); rect(x + 0.39, 0.12, 0.012, 1.85, 'rgba(0,0,0,.6)');
    if (rnd() < 0.4) mancha(g, X(x + 0.2), Y(0.5 + rnd()), 14, 'rgba(0,0,0,.3)');
  }
  sombraSuelo(HUECO + 3.1, 2.4);
  // espejo de pared
  { const x = HUECO * 2 + 1.0, w = 3.4; rect(x - 0.06, 0.25, w + 0.12, 2.1, '#2b2723');
    const gr = g.createLinearGradient(X(x), Y(2.3), X(x + w), Y(0.3)); gr.addColorStop(0, '#5d6466'); gr.addColorStop(0.45, '#8a8f8c'); gr.addColorStop(0.55, '#6e7472'); gr.addColorStop(1, '#3f4446');
    g.fillStyle = gr; g.fillRect(X(x), Y(2.3), w * sx, 2.0 * sy);
    for (let i = 0; i < 5; i++) { g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 6; g.beginPath(); g.moveTo(X(x + 0.3 + i * 0.7), Y(2.2)); g.lineTo(X(x + 0.7 + i * 0.7), Y(0.4)); g.stroke(); } }
  // banco con toallas
  { const x = HUECO * 3 + 1.0; rect(x, 0.42, 2.2, 0.07, '#6b4b2e'); rect(x + 0.1, 0.12, 0.06, 0.3, '#2a201a'); rect(x + 2.04, 0.12, 0.06, 0.3, '#2a201a');
    rect(x + 0.4, 0.49, 0.5, 0.08, '#c8c2b4'); rect(x + 1.3, 0.49, 0.4, 0.06, '#7a1d1a'); sombraSuelo(x + 1.1, 2.2);
    for (const bx of [x + 2.6, x + 3.05]) { g.fillStyle = '#3b2a1e'; g.beginPath(); g.arc(X(bx), Y(0.3), 0.18 * sx, 0, Math.PI * 2); g.fill(); } }   // balones medicinales
  // espalderas de madera
  { const x = HUECO * 5 + 0.9, w = 1.7; for (const xx of [x, x + w]) rect(xx, 0.12, 0.08, 2.6, '#7a5634');
    for (let r = 0; r < 14; r++) rect(x, 0.3 + r * 0.17, w, 0.035, '#8d6640'); }
  // plataforma de pera
  { const x = HUECO * 5 + 3.6; rect(x - 0.6, 2.1, 1.2, 0.09, '#5b3f26'); rect(x - 0.03, 2.1, 0.06, 0.6, '#3a2a1c');
    g.fillStyle = '#6a1a16'; g.beginPath(); g.ellipse(X(x), Y(1.93), 0.09 * sx, 0.14 * sy, 0, 0, Math.PI * 2); g.fill(); }
  // cuerdas de saltar colgadas
  for (let i = 0; i < 3; i++) { const x = HUECO * 3 + 4.0 + i * 0.25; g.strokeStyle = ['#8c2a22', '#2b2b2b', '#5b6a3a'][i]; g.lineWidth = 3;
    g.beginPath(); g.moveTo(X(x), Y(1.9)); g.bezierCurveTo(X(x - 0.15), Y(0.9), X(x + 0.2), Y(0.9), X(x + 0.05), Y(1.9)); g.stroke(); }
  // reloj de pared (solo marcas)
  { const x = HUECO * 2.5 + 0.6, y = 4.6, r = 0.32; g.fillStyle = '#d8d0bd'; g.beginPath(); g.arc(X(x), Y(y), r * sx, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#2a2420'; g.lineWidth = 5; g.stroke();
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.lineWidth = 2; g.beginPath(); g.moveTo(X(x + Math.cos(a) * r * 0.8), Y(y + Math.sin(a) * r * 0.8 * sx / sy)); g.lineTo(X(x + Math.cos(a) * r * 0.95), Y(y + Math.sin(a) * r * 0.95 * sx / sy)); g.stroke(); }
    g.lineWidth = 3; g.beginPath(); g.moveTo(X(x), Y(y)); g.lineTo(X(x + 0.15), Y(y + 0.08)); g.moveTo(X(x), Y(y)); g.lineTo(X(x - 0.05), Y(y + 0.22)); g.stroke(); }
  // lámparas del fondo, encendidas
  for (let x = HUECO * 0.25; x < C; x += HUECO / 2) {
    g.strokeStyle = 'rgba(40,34,30,.9)'; g.lineWidth = 2; g.beginPath(); g.moveTo(X(x), Y(TECHO + 0.6)); g.lineTo(X(x), Y(5.25)); g.stroke();
    g.fillStyle = '#1f2a24'; g.beginPath(); g.moveTo(X(x - 0.25), Y(5.0)); g.lineTo(X(x + 0.25), Y(5.0)); g.lineTo(X(x + 0.08), Y(5.25)); g.lineTo(X(x - 0.08), Y(5.25)); g.closePath(); g.fill();
    mancha(g, X(x), Y(4.95), 26, 'rgba(255,220,160,.9)');
    const cono = g.createLinearGradient(0, Y(5.0), 0, Y(2.6)); cono.addColorStop(0, 'rgba(255,215,150,.18)'); cono.addColorStop(1, 'rgba(255,215,150,0)');
    g.fillStyle = cono; g.beginPath(); g.moveTo(X(x - 0.22), Y(5.0)); g.lineTo(X(x + 0.22), Y(5.0)); g.lineTo(X(x + 1.1), Y(2.6)); g.lineTo(X(x - 1.1), Y(2.6)); g.closePath(); g.fill();
  }
  // suciedad, sombra del encuentro con el suelo y viñeta hacia el techo
  for (let i = 0; i < 420; i++) mancha(g, rnd() * W, Y(rnd() * TECHO), 10 + rnd() * 90, `rgba(20,14,10,${0.06 + rnd() * 0.12})`);
  for (let i = 0; i < 40; i++) {   // humedad que baja del techo
    const x = rnd() * W, l = 1 + rnd() * 3, gr = g.createLinearGradient(0, Y(TECHO), 0, Y(TECHO - l));
    gr.addColorStop(0, 'rgba(30,22,16,.4)'); gr.addColorStop(1, 'rgba(30,22,16,0)'); g.fillStyle = gr; g.fillRect(x, Y(TECHO), (0.2 + rnd() * 0.8) * sx, l * sy);
  }
  granoLienzo(g, W, H, 60000, 0.06);
  const pie = g.createLinearGradient(0, Y(0.5), 0, H); pie.addColorStop(0, 'rgba(0,0,0,0)'); pie.addColorStop(1, 'rgba(0,0,0,.55)');
  g.fillStyle = pie; g.fillRect(0, Y(0.5), W, 0.5 * sy);
  const alto = g.createLinearGradient(0, Y(TECHO), 0, Y(3.5)); alto.addColorStop(0, 'rgba(8,6,5,.6)'); alto.addColorStop(1, 'rgba(8,6,5,0)');
  g.fillStyle = alto; g.fillRect(0, Y(TECHO), W, (TECHO - 3.5) * sy);
  g.fillStyle = 'rgba(12,9,7,.3)'; g.fillRect(0, 0, W, H);   // más oscuro todo: la luz está en el ring
  const t = texturaDe(c); t.wrapS = THREE.RepeatWrapping;
  return t;
}

// ------------------------------------------------------------------ gimnasio: suelo de madera, telón pintado y techo oscuro
const gimnasio = new THREE.Group();
scene.add(gimnasio);
const tarima = new THREE.Mesh(new THREE.CircleGeometry(R_TELON, 96), new THREE.MeshStandardMaterial({ map: texturaMadera(), roughness: 0.78 }));
tarima.rotation.x = -Math.PI / 2; tarima.position.y = -H_RING; tarima.receiveShadow = true;
const telon = new THREE.Mesh(new THREE.CylinderGeometry(R_TELON, R_TELON, ALTO_TELON, 160, 1, true),
  new THREE.MeshBasicMaterial({ map: texturaGimnasio(), side: THREE.BackSide, color: 0xb0a89e }));
telon.position.y = -H_RING + ALTO_TELON / 2;
const techo = new THREE.Mesh(new THREE.CircleGeometry(R_TELON, 64), new THREE.MeshBasicMaterial({ color: 0x080706 }));
techo.rotation.x = Math.PI / 2; techo.position.y = -H_RING + ALTO_TELON;
gimnasio.add(tarima, telon, techo);

// ------------------------------------------------------------------ ring: tarima, lona, faldón, postes, esquinas y cuerdas
const ring = new THREE.Group();
scene.add(ring);
const lona = new THREE.Mesh(new THREE.PlaneGeometry(BORDE * 2, BORDE * 2), new THREE.MeshStandardMaterial({ map: texturaLona(), roughness: 0.95 }));
lona.rotation.x = -Math.PI / 2; lona.receiveShadow = true;
ring.add(lona);
const telaFaldon = new THREE.MeshStandardMaterial({ map: texturaFaldon(), roughness: 0.9 });
const cantoLona = new THREE.MeshStandardMaterial({ color: 0x1d1a18, roughness: 0.7 });
for (let i = 0; i < 4; i++) {
  const lado = new THREE.Group(); lado.rotation.y = i * Math.PI / 2;
  const faldon = new THREE.Mesh(new THREE.PlaneGeometry(BORDE * 2, H_RING), telaFaldon);
  faldon.position.set(0, -H_RING / 2, BORDE); faldon.receiveShadow = true;
  const canto = new THREE.Mesh(new THREE.BoxGeometry(BORDE * 2 + 0.08, 0.09, 0.08), cantoLona);
  canto.position.set(0, -0.035, BORDE);
  lado.add(faldon, canto);
  ring.add(lado);
}
const acero = new THREE.MeshStandardMaterial({ color: 0x2d2f33, roughness: 0.45, metalness: 0.7 });
const ESQ = RING + 0.14, ALTURAS_CUERDA = [0.44, 0.76, 1.08, 1.4];
const colorEsquina = [0x9b1e19, 0xd8d2c4, 0x1f3f78, 0xd8d2c4];   // roja, neutral, azul, neutral
[[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sz], i) => {
  const poste = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, H_RING + 1.62, 16), acero);
  poste.position.set(sx * ESQ, (1.62 - H_RING) / 2, sz * ESQ); poste.castShadow = true;
  const prot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.14, 0.2), new THREE.MeshStandardMaterial({ color: colorEsquina[i], roughness: 0.55 }));
  prot.position.set(sx * (ESQ - 0.07), 0.94, sz * (ESQ - 0.07)); prot.rotation.y = Math.PI / 4; prot.castShadow = true;
  ring.add(poste, prot);
});
// cuerdas: algo combadas en medio, unidas por un separador de tela en el centro de cada lado
const colorCuerda = [0xcfc7b6, 0xcfc7b6, 0xcfc7b6, 0x9b1e19];
const separador = new THREE.MeshStandardMaterial({ color: 0x5e1c18, roughness: 0.8 });
const ladosCuerdas = [];   // { n: normal hacia fuera, mats, op }
for (let i = 0; i < 4; i++) {
  const ang = i * Math.PI / 2, ux = Math.cos(ang), uz = Math.sin(ang);   // lado i: a lo largo de (−uz, ux), en (ux, uz)·RING
  const mats = [];
  ALTURAS_CUERDA.forEach((h, j) => {
    const a = new THREE.Vector3(ux * RING + uz * ESQ, h, uz * RING - ux * ESQ), b = new THREE.Vector3(ux * RING - uz * ESQ, h, uz * RING + ux * ESQ);
    const m = a.clone().lerp(b, 0.5); m.y -= 0.028; m.x += ux * 0.015; m.z += uz * 0.015;
    const mat = new THREE.MeshStandardMaterial({ color: colorCuerda[j], roughness: 0.7, transparent: true });
    const tubo = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 32, 0.022, 10, false), mat);
    tubo.castShadow = true; mats.push(mat);
    ring.add(tubo);
  });
  const sep = new THREE.Mesh(new THREE.BoxGeometry(0.06, ALTURAS_CUERDA[3] - ALTURAS_CUERDA[0] + 0.08, 0.05), separador);
  sep.position.set(ux * (RING + 0.012), (ALTURAS_CUERDA[0] + ALTURAS_CUERDA[3]) / 2 - 0.028, uz * (RING + 0.012)); sep.rotation.y = -ang;
  const matSep = separador.clone(); matSep.transparent = true; sep.material = matSep; mats.push(matSep);
  ring.add(sep);
  ladosCuerdas.push({ n: new THREE.Vector2(ux, uz), mats, op: 1 });
}
// si la cámara queda por fuera de un lado, sus cuerdas se vuelven casi transparentes para no tapar al boxeador
function cuerdasSegunCamara(cam, dt) {
  for (const l of ladosCuerdas) {
    const fuera = cam.x * l.n.x + cam.z * l.n.y > RING - 0.1;
    l.op += ((fuera ? 0.14 : 1) - l.op) * Math.min(1, dt * 8);
    for (const m of l.mats) { m.opacity = l.op; m.depthWrite = l.op > 0.95; }
  }
}

// lámparas industriales colgadas sobre el ring (pantalla verde esmaltada, bombilla y foco hacia la lona)
const esmalte = new THREE.MeshStandardMaterial({ color: 0x24382d, roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide });
const bombillaMat = new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffd9a0, emissiveIntensity: 3 });
const cable = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.8 });
for (const z of [-1.9, 1.9]) {
  const lampara = new THREE.Group(); lampara.position.set(0, 4.1, z);
  const pantalla = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.26, 32, 1, true), esmalte); pantalla.position.y = 0.0;
  const bombilla = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), bombillaMat); bombilla.position.y = -0.08;
  const cuerda = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, ALTO_TELON, 6), cable); cuerda.position.y = ALTO_TELON / 2 + 0.12;
  lampara.add(pantalla, bombilla, cuerda);
  const luz = new THREE.SpotLight(0xffd6a0, 34, 10, 0.78, 0.75, 1.5);
  luz.position.set(0, -0.1, 0); luz.target.position.set(0, -4.1, -z * 0.35);
  lampara.add(luz, luz.target);
  scene.add(lampara);
}

// polvo flotando en la luz de las lámparas
const N_POLVO = 700;
const polvoPos = new Float32Array(N_POLVO * 3), polvoFase = new Float32Array(N_POLVO);
for (let i = 0; i < N_POLVO; i++) {
  const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 2.7;
  polvoPos.set([Math.cos(a) * r, 0.3 + rnd() * 3.6, Math.sin(a) * r], i * 3); polvoFase[i] = rnd() * 100;
}
const polvoGeo = new THREE.BufferGeometry(); polvoGeo.setAttribute('position', new THREE.BufferAttribute(polvoPos, 3));
const [cpv, gpv] = lienzoTex(32, 32); mancha(gpv, 16, 16, 16, 'rgba(255,235,200,1)');
const polvo = new THREE.Points(polvoGeo, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(cpv), size: 0.022, transparent: true, opacity: 0.45,
  depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe2b8 }));
scene.add(polvo);
function moverPolvo(t, dt) {
  if (sinMov) return;
  const p = polvoGeo.attributes.position;
  for (let i = 0; i < N_POLVO; i++) {
    const f = polvoFase[i];
    let y = p.getY(i) + dt * (0.03 + 0.02 * Math.sin(f));
    if (y > 3.9) y = 0.3;
    p.setXYZ(i, p.getX(i) + Math.sin(t * 0.3 + f) * dt * 0.04, y, p.getZ(i) + Math.cos(t * 0.27 + f) * dt * 0.04);
  }
  p.needsUpdate = true;
}

// chispa del impacto
function texturaChispa() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.3, 'rgba(255,190,90,.7)'); gr.addColorStop(1, 'rgba(255,120,40,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const chispaMat = new THREE.SpriteMaterial({ map: texturaChispa(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
const chispas = [];
function chispa(p, fuerza) {
  const s = new THREE.Sprite(chispaMat.clone());
  s.position.copy(p); s.scale.setScalar(0.05);
  scene.add(s);
  chispas.push({ s, t: 0, max: 0.25 + 0.15 * fuerza });
}

// ------------------------------------------------------------------ sonido (empieza con la primera tecla)
let audio = null;
const sonido = { on: true };   // objeto: los modos lo cambian desde fuera
function ctx() {
  if (!audio) { try { audio = new AudioContext(); } catch (e) { audio = null; } }
  if (audio && audio.state === 'suspended') audio.resume();
  return audio;
}
function ruido(dur) {
  const a = ctx(); const b = a.createBuffer(1, a.sampleRate * dur, a.sampleRate); const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = a.createBufferSource(); s.buffer = b; return s;
}
function golpeSonido(f) {
  if (!sonido.on || !ctx()) return;
  const a = audio, t = a.currentTime;
  const n = ruido(0.25), lp = a.createBiquadFilter(), g = a.createGain();
  lp.type = 'lowpass'; lp.frequency.value = 500 + 300 * f;
  g.gain.setValueAtTime(0.9 * Math.min(f, 1.6) / 1.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
  n.connect(lp).connect(g).connect(a.destination); n.start(t);
  const o = a.createOscillator(), go = a.createGain();
  o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
  go.gain.setValueAtTime(0.7, t); go.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
  o.connect(go).connect(a.destination); o.start(t); o.stop(t + 0.22);
}
function aireSonido() {
  if (!sonido.on || !ctx()) return;
  const a = audio, t = a.currentTime;
  const n = ruido(0.18), hp = a.createBiquadFilter(), g = a.createGain();
  hp.type = 'bandpass'; hp.frequency.setValueAtTime(900, t); hp.frequency.exponentialRampToValueAtTime(2500, t + 0.15);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
  n.connect(hp).connect(g).connect(a.destination); n.start(t);
}

// ------------------------------------------------------------------ modelos
const loader = new GLTFLoader();
// .glb directo; .json = glTF con el binario en base64 (donde no se pueden servir .glb): se rehace el GLB en memoria
// y se le pasa al loader, sin que pida URLs data: (las bloquean algunos visores)
async function leerModelo(archivo) {
  if (archivo.endsWith('.glb')) return loader.loadAsync(archivo);
  const r = await fetch(archivo);
  if (!r.ok) throw new Error(`${archivo} (${r.status})`);
  const j = await r.json();
  const uri = j.buffers[0].uri; delete j.buffers[0].uri;
  const b64 = atob(uri.slice(uri.indexOf(',') + 1));
  const bin = new Uint8Array(b64.length);
  for (let i = 0; i < b64.length; i++) bin[i] = b64.charCodeAt(i);
  let js = new TextEncoder().encode(JSON.stringify(j));
  const pad = n => (4 - (n % 4)) % 4;
  const jl = js.length + pad(js.length), bl = bin.length + pad(bin.length);
  const glb = new ArrayBuffer(12 + 8 + jl + 8 + bl), dv = new DataView(glb), u8 = new Uint8Array(glb);
  dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, glb.byteLength, true);
  dv.setUint32(12, jl, true); dv.setUint32(16, 0x4E4F534A, true);
  u8.set(js, 20); u8.fill(0x20, 20 + js.length, 20 + jl);
  dv.setUint32(20 + jl, bl, true); dv.setUint32(24 + jl, 0x004E4942, true);
  u8.set(bin, 28 + jl);
  return loader.parseAsync(glb, '');
}

function hueso(root, n) { return root.getObjectByName('mixamorig' + n); }

// el mismo clip sin el avance de la cadera: se le quita la deriva lineal (de principio a fin) y conserva el vaivén del
// cuerpo dentro del paso. Así se puede repetir en bucle mientras la raíz avanza por código
function enSitio(clip) {
  const c = clip.clone(); c.name = clip.name + '_sitio';
  const pista = c.tracks.find(t => t.name.endsWith('Hips.position'));
  if (pista) {
    const v = pista.values, t = pista.times, n = t.length, T = t[n - 1] - t[0] || 1;
    const d = [v[(n - 1) * 3] - v[0], v[(n - 1) * 3 + 1] - v[1], v[(n - 1) * 3 + 2] - v[2]];
    for (let i = 0; i < n; i++) { const u = (t[i] - t[0]) / T; for (let k = 0; k < 3; k++) v[i * 3 + k] -= d[k] * u; }
  }
  return c;
}
function aMundo(v, yaw) {   // del boxeador (mirando a +Z) al mundo
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return new THREE.Vector3(v.x * c + v.y * s, 0, -v.x * s + v.y * c);
}

export {
  aviso, fallo, DATOS, FPS, VEL_ANIM, VEL_ESQUIVA, ESQUIVAS, PASOS, VEL_ADELANTE, VEL_LADO, VEL_ATRAS, ACEL, FRENO,
  T_CICLO_MIN, T_CICLO_MAX, DASH_VEL, DASH_T, R_SACO, ALTO_SACO, CADENA, PIVOTE_Y, R_GUANTE, RING, BORDE, H_RING, R_JUG, LIM,
  R_TELON, ALTO_TELON, GOLPES, TECLAS, DIRS, bajo, sinMov, lienzo, renderer, scene, camera, sol, rnd, lienzoTex, texturaDe,
  mancha, granoLienzo, gimnasio, ring, ladosCuerdas, cuerdasSegunCamara, moverPolvo, polvo, chispaMat, chispas, chispa,
  ctx, ruido, golpeSonido, aireSonido, sonido, leerModelo, hueso, enSitio, aMundo
};
