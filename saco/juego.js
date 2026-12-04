// Saco libre: el boxeador (modelo Fuerte) se mueve por un ring alrededor de un saco y le pega con las acciones de la app.
// La escena (gimnasio, ring, sonido, carga de modelos) está en comun.js.
import * as THREE from 'three';
import {
  aviso, fallo, DATOS, FPS, VEL_ANIM, VEL_ESQUIVA, ESQUIVAS, PASOS, VEL_ADELANTE, VEL_LADO, VEL_ATRAS, ACEL, FRENO,
  T_CICLO_MIN, T_CICLO_MAX, DASH_VEL, DASH_T, R_SACO, ALTO_SACO, CADENA, PIVOTE_Y, R_GUANTE, RING, BORDE, H_RING, R_JUG, LIM,
  R_TELON, ALTO_TELON, GOLPES, TECLAS, DIRS, bajo, sinMov, lienzo, renderer, scene, camera, sol, rnd, lienzoTex, texturaDe,
  mancha, granoLienzo, gimnasio, ring, ladosCuerdas, cuerdasSegunCamara, moverPolvo, polvo, chispaMat, chispas, chispa,
  ctx, ruido, golpeSonido, aireSonido, sonido, leerModelo, hueso, enSitio, aMundo
} from './comun.js';

// viga, gancho y saco
const viga = new THREE.Mesh(new THREE.BoxGeometry(4, 0.16, 0.16), new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.6, metalness: 0.4 }));
viga.position.set(0, PIVOTE_Y + 0.08, 0);
scene.add(viga);
const TECHO_Y = ALTO_TELON - H_RING;
for (const x of [-1.7, 1.7]) {
  const barra = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, TECHO_Y - PIVOTE_Y - 0.16, 8), viga.material);
  barra.position.set(x, (TECHO_Y + PIVOTE_Y + 0.16) / 2, 0); scene.add(barra);
}
// Saco de cuero: hombros redondeados arriba y abajo, el relleno algo caído hacia el fondo, pliegues bajo cada cadena
// (el peso tira de la tapa hacia ellas), textura de cuero con grano, costuras y bandas, y una abolladura local donde
// entra el guante. En la malla del cilindro: θ = 2π·u, x = r·sen θ, z = r·cos θ; en las texturas, arriba = tapa.
const saco = new THREE.Group();
scene.add(saco);
const SEG_R = 96, SEG_A = 64, TOPE_R = 0.86;
const azar = (() => { let s = 20261202; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();   // fijo: mismas arrugas siempre
const PLIEGUES = [];   // { th, curva, largo, ancho, hondo } (largo, ancho y hondo en m; hondo < 0: hendido, > 0: lomo)
for (let k = 0; k < 4; k++) {
  const th0 = Math.PI / 4 + k * Math.PI / 2;      // bajo el anclaje de la cadena k
  for (let j = 0; j < 5; j++) {
    const lado = j % 2 ? 1 : -1, abre = (0.04 + 0.09 * j) * lado;
    PLIEGUES.push({ th: th0 + abre + (azar() - 0.5) * 0.05, curva: abre * (0.8 + azar()), largo: 0.12 + 0.16 * azar() * (1 - j * 0.12),
      ancho: 0.010 + 0.012 * azar(), hondo: (j % 2 ? -1 : 1) * (0.0025 + 0.0025 * azar()) });
  }
  PLIEGUES.push({ th: th0 + Math.PI / 4 + (azar() - 0.5) * 0.1, curva: 0, largo: 0.06 + 0.04 * azar(), ancho: 0.02, hondo: -0.004 });   // entre cadenas cuelga
}
const suave = (a, b, x) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const difAng = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
function relievePliegues(th, d) {   // d: metros desde la tapa hacia abajo
  let r = 0;
  for (const p of PLIEGUES) {
    if (d >= p.largo) continue;
    const t = d / p.largo, s = R_SACO * difAng(th, p.th + p.curva * t);
    r += p.hondo * (1 - t) ** 1.5 * suave(0, 0.025, d) * Math.exp(-((s / p.ancho) ** 2));
  }
  return r;
}
function radioSaco(th, d) {
  const e = ALTO_SACO - d;
  let r = R_SACO;
  r *= 1 - (1 - TOPE_R) * (1 - suave(0, 0.11, d)) ** 2;            // hombro de arriba, bien relleno
  r *= 1 - 0.07 * (1 - suave(0, 0.05, e)) ** 2;                    // fondo redondeado
  r *= 1 + 0.018 * suave(0.35, 0.85, d / ALTO_SACO) * suave(0, 0.12, e);   // el relleno pesa abajo
  return r + relievePliegues(th, d);
}
const geoSaco = new THREE.CylinderGeometry(R_SACO, R_SACO, ALTO_SACO, SEG_R, SEG_A, true);
const vSaco = { th: [], y: [], r: [] };
{
  const p = geoSaco.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const col = i % (SEG_R + 1), th = col / SEG_R * Math.PI * 2, y = p.getY(i), r = radioSaco(th, ALTO_SACO / 2 - y);
    vSaco.th.push(th); vSaco.y.push(y); vSaco.r.push(r);
    p.setXYZ(i, r * Math.sin(th), y, r * Math.cos(th));
  }
}
function normalesSaco() {   // sin raya en la costura del cilindro (primera y última columna son los mismos puntos)
  geoSaco.computeVertexNormals();
  const n = geoSaco.attributes.normal;
  for (let f = 0; f <= SEG_A; f++) {
    const a = f * (SEG_R + 1), b = a + SEG_R;
    const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
  }
  n.needsUpdate = true;
}
normalesSaco();

// texturas del cuero (1024 × 1024: ancho = vuelta entera, alto = largo del saco)
function texturasCuero() {
  const N = 1024, m = N / ALTO_SACO;   // px por metro en vertical
  const col = document.createElement('canvas'), rel = document.createElement('canvas');
  col.width = col.height = rel.width = rel.height = N;
  const g = col.getContext('2d'), b = rel.getContext('2d');
  g.fillStyle = '#741511'; g.fillRect(0, 0, N, N);
  b.fillStyle = '#808080'; b.fillRect(0, 0, N, N);
  for (let i = 0; i < 260; i++) {   // manchas suaves del cuero
    const x = azar() * N, y = azar() * N, r = 20 + azar() * 90, gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, azar() < 0.5 ? 'rgba(0,0,0,.10)' : 'rgba(255,170,150,.06)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  for (let i = 0; i < 160; i++) {   // rozaduras claras donde se pega (mitad del saco)
    const x = azar() * N, y = N * (0.3 + 0.45 * azar()), l = 8 + azar() * 30, a = azar() * Math.PI;
    g.strokeStyle = `rgba(255,200,180,${0.04 + azar() * 0.05})`; g.lineWidth = 1 + azar() * 2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  // bandas oscuras: arriba y abajo 10 cm, raya fina a 0,12 m sobre el centro
  const bandas = [[0, 0.1], [ALTO_SACO - 0.1, ALTO_SACO], [ALTO_SACO / 2 - 0.13, ALTO_SACO / 2 - 0.11]];
  for (const [d0, d1] of bandas) {
    g.fillStyle = '#1e1918'; g.fillRect(0, d0 * m, N, (d1 - d0) * m);
    b.fillStyle = '#5a5a5a';
    for (const d of [d0, d1]) if (d > 0 && d < ALTO_SACO) b.fillRect(0, d * m - 2, N, 4);   // canto cosido: surco
    g.strokeStyle = 'rgba(190,170,150,.55)'; g.lineWidth = 2; g.setLineDash([7, 6]);
    for (const d of [d0, d1]) if (d > 0.02 && d < ALTO_SACO - 0.02 && d1 - d0 > 0.05) {
      const yy = (d === d0 ? d + 0.012 : d - 0.012) * m; g.beginPath(); g.moveTo(0, yy); g.lineTo(N, yy); g.stroke();
    }
    g.setLineDash([]);
  }
  for (let k = 0; k < 4; k++) {   // costuras verticales entre paneles
    const x = k * N / 4 + 1;
    b.fillStyle = '#4a4a4a'; b.fillRect(x - 2, 0, 4, N);
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x - 1.5, 0, 3, N);
    g.strokeStyle = 'rgba(200,120,110,.5)'; g.lineWidth = 1.6; g.setLineDash([6, 6]);
    for (const dx of [-7, 7]) { g.beginPath(); g.moveTo(x + dx, 0.1 * m); g.lineTo(x + dx, (ALTO_SACO - 0.1) * m); g.stroke(); }
    g.setLineDash([]);
  }
  // grano fino (en color y relieve) y pliegues (relieve y algo de sombra en el color)
  const ic = g.getImageData(0, 0, N, N), ib = b.getImageData(0, 0, N, N), pc = ic.data, pb = ib.data;
  const finos = [];   // arrugas finas solo en el relieve, más numerosas que las de la malla
  for (let k = 0; k < 4; k++) for (let j = 0; j < 9; j++)
    finos.push({ th: Math.PI / 4 + k * Math.PI / 2 + (azar() - 0.5) * 0.9, curva: (azar() - 0.5) * 0.4, largo: 0.04 + 0.12 * azar(), ancho: 0.003 + 0.004 * azar(), hondo: azar() < 0.5 ? -1 : 1 });
  for (let y = 0; y < N; y++) {
    const d = y / m;
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4, gr = (azar() - 0.5);
      let h = gr * 26, sombra = 1 + gr * 0.10;
      if (d < 0.3) {
        const th = x / N * Math.PI * 2, pl = relievePliegues(th, d);
        h += pl * 9000; sombra *= 1 + Math.min(0, pl) * 40;
        for (const f of finos) {
          if (d >= f.largo) continue;
          const t = d / f.largo, s = R_SACO * difAng(th, f.th + f.curva * t);
          h += f.hondo * 40 * (1 - t) * Math.exp(-((s / f.ancho) ** 2));
        }
      }
      for (let c = 0; c < 3; c++) pc[i + c] = Math.min(255, pc[i + c] * sombra);
      for (let c = 0; c < 3; c++) pb[i + c] = THREE.MathUtils.clamp(pb[i + c] + h, 0, 255);
    }
  }
  g.putImageData(ic, 0, 0); b.putImageData(ib, 0, 0);
  const tc = new THREE.CanvasTexture(col), tb = new THREE.CanvasTexture(rel);
  tc.colorSpace = THREE.SRGBColorSpace; tc.anisotropy = tb.anisotropy = 8;
  return [tc, tb];
}
function texturaGrano() {   // tapa y fondo: cuero oscuro con su grano
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), im = g.createImageData(256, 256);
  for (let i = 0; i < im.data.length; i += 4) { const v = 128 + (azar() - 0.5) * 40; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0);
  g.strokeStyle = '#555'; g.lineWidth = 3; g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2); g.stroke();   // costura del borde
  return new THREE.CanvasTexture(c);
}
const [mapaCuero, relieveCuero] = texturasCuero();
const cuero = new THREE.MeshStandardMaterial({ map: mapaCuero, bumpMap: relieveCuero, bumpScale: 1.6, roughness: 0.48 });
const grano = texturaGrano();
const cueroOscuro = new THREE.MeshStandardMaterial({ color: 0x1d1a19, roughness: 0.55, bumpMap: grano, bumpScale: 1.2 });
const cuerpoSaco = new THREE.Mesh(geoSaco, cuero);
cuerpoSaco.castShadow = true;
saco.add(cuerpoSaco);
// arriba: la bota de cuero, abombada por el relleno (no plana), con su vivo cosido en el borde y cuatro lengüetas con
// argolla, donde enganchan las cadenas
const R_TAPA = R_SACO * TOPE_R, H_CUPULA = 0.05;
const alturaCupula = r => H_CUPULA * Math.sqrt(Math.max(0, 1 - (r / R_TAPA) ** 2));
const R_ANCLA = R_SACO * 0.58, Y_ARGOLLA = 0.022, Y_ANCLA = alturaCupula(R_ANCLA) + 2 * Y_ARGOLLA;   // arriba de la argolla
const perfilCupula = [];
for (let k = 0; k <= 20; k++) { const a = (1 - k / 20) * Math.PI / 2; perfilCupula.push(new THREE.Vector2(R_TAPA * Math.sin(a) + 1e-4, H_CUPULA * Math.cos(a))); }
const tapa = new THREE.Mesh(new THREE.LatheGeometry(perfilCupula, 64), cueroOscuro);
tapa.position.y = ALTO_SACO / 2; tapa.castShadow = true;
const vivo = new THREE.Mesh(new THREE.TorusGeometry(R_TAPA, 0.0085, 10, 72), cueroOscuro);
vivo.rotation.x = Math.PI / 2; vivo.position.y = ALTO_SACO / 2 + 0.002;
cuerpoSaco.add(tapa, vivo);
const metalArgolla = new THREE.MeshStandardMaterial({ color: 0xa4a8ad, roughness: 0.3, metalness: 0.9 });
const lengueta = new THREE.MeshStandardMaterial({ color: 0x3e281b, roughness: 0.55, bumpMap: grano, bumpScale: 0.8 });
for (let i = 0; i < 4; i++) {
  const a = i * Math.PI / 2 + Math.PI / 4, g = new THREE.Group();
  g.rotation.y = Math.PI / 2 - a;                       // dentro del grupo, +Z apunta hacia fuera, hacia (cos a, sin a)
  g.position.y = ALTO_SACO / 2;
  const rL = R_ANCLA + 0.012, pend = Math.atan(H_CUPULA * rL / (R_TAPA ** 2 * Math.sqrt(Math.max(0.05, 1 - (rL / R_TAPA) ** 2))));
  const tira = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.056), lengueta);
  tira.position.set(0, alturaCupula(rL) + 0.002, rL); tira.rotation.x = pend; tira.castShadow = true;
  const remache = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.004, 10), metalArgolla);
  remache.position.set(0, alturaCupula(rL + 0.016) + 0.006, rL + 0.016);
  const hebilla = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.008, 0.012), metalArgolla);
  hebilla.position.set(0, alturaCupula(R_ANCLA) + 0.006, R_ANCLA); hebilla.rotation.x = pend;
  const argolla = new THREE.Mesh(new THREE.TorusGeometry(Y_ARGOLLA - 0.004, 0.004, 8, 24), metalArgolla);
  argolla.rotation.y = Math.PI / 2; argolla.position.set(0, alturaCupula(R_ANCLA) + Y_ARGOLLA, R_ANCLA); argolla.castShadow = true;
  g.add(tira, remache, hebilla, argolla);
  cuerpoSaco.add(g);
}
const fondo = new THREE.Mesh(new THREE.CircleGeometry(R_SACO * 0.93, 48), cueroOscuro);
fondo.rotation.x = Math.PI / 2; fondo.position.y = -ALTO_SACO / 2;
cuerpoSaco.add(fondo);

// abolladura del golpe: hunde la piel alrededor del punto (θ, y) lo que diga bolsa.abolla
const abollon = { th: 0, y: 0, dibujada: 0 };
const ANCHO_ABOLLA = 0.075;
function abollarSaco(hondo) {
  if (Math.abs(hondo - abollon.dibujada) < 2e-4) return;
  abollon.dibujada = hondo;
  const p = geoSaco.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const th = vSaco.th[i], y = vSaco.y[i], s = R_SACO * difAng(th, abollon.th), dy = y - abollon.y;
    const w = Math.exp(-(s * s + dy * dy) / (2 * ANCHO_ABOLLA * ANCHO_ABOLLA)), r = vSaco.r[i] - hondo * w;
    p.setXYZ(i, r * Math.sin(th), y, r * Math.cos(th));
  }
  p.needsUpdate = true;
  normalesSaco();
}

// ------------------------------------------------------------------ física del saco y de las cadenas
// El saco es un cuerpo rígido de dos partículas (centro de la tapa T y del fondo B) colgado de un girador S, que
// cuelga del gancho de la viga con una cadena corta. Todo son restricciones de distancia (dinámica por posiciones,
// varios subpasos por fotograma): la barra T-B no cambia de largo y cada una de las cuatro cadenas, del girador al
// borde de la tapa, es inextensible pero solo tira (si un gancho levanta el saco, se afloja). Cada cadena tensa empuja
// el saco como cuerpo rígido (traslación y giro), así que tienden a dejarlo alineado con ellas: un golpe abajo lo
// inclina y uno en el centro lo balancea entero. Las cadenas se dibujan rectas si están tensas y combadas si no.
const GANCHO = new THREE.Vector3(0, PIVOTE_Y, 0);
const L_GIRAT = 0.14, L_TS = CADENA - L_GIRAT, L_CAD = Math.hypot(L_TS - Y_ANCLA, R_ANCLA);   // las cadenas acaban en las argollas
const W_S = 0.5, W_T = 1 / 17, W_B = 1 / 17;   // inversas de las masas: girador 2 kg, saco 34 kg
// traslación y giro del saco al tirar de él una cadena (giro con la inercia de un cilindro macizo de 34 kg)
const W_M = 1 / (1 / W_T + 1 / W_B), W_I = 12 / ((1 / W_T + 1 / W_B) * (3 * R_SACO ** 2 + ALTO_SACO ** 2));
const SUB = 8, ITER = 6, AIRE = 0.6;
const bolsa = {
  S: GANCHO.clone().setY(PIVOTE_Y - L_GIRAT), T: new THREE.Vector3(0, PIVOTE_Y - CADENA, 0), B: new THREE.Vector3(0, PIVOTE_Y - CADENA - ALTO_SACO, 0),
  vS: new THREE.Vector3(), vT: new THREE.Vector3(), vB: new THREE.Vector3(), giro: 0, vgiro: 0, abolla: 0, vabolla: 0,
};
const _d = new THREE.Vector3(), _p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
function distancia(p, wp, q, wq, L, modo, k = 1) {   // modo 0: igual · 1: como máximo (cadena) · -1: como mínimo
  _d.subVectors(q, p); const l = _d.length(), e = l - L, w = wp + wq;
  if (l < 1e-6 || !w || (modo === 1 && e <= 0) || (modo === -1 && e >= 0)) return;
  _d.multiplyScalar(k * e / (l * w));
  p.addScaledVector(_d, wp); q.addScaledVector(_d, -wq);
}
const qSaco = new THREE.Quaternion(), _qg = new THREE.Quaternion(), EJE_Y = new THREE.Vector3(0, 1, 0);
function orientarSaco() {
  qSaco.setFromUnitVectors(EJE_Y, _d.subVectors(bolsa.T, bolsa.B).normalize()).multiply(_qg.setFromAxisAngle(EJE_Y, bolsa.giro));
}
function anclaje(i, out) {   // argolla de la bota donde se engancha la cadena i
  const a = i * Math.PI / 2 + Math.PI / 4;
  return out.set(Math.cos(a) * R_ANCLA, Y_ANCLA, Math.sin(a) * R_ANCLA).applyQuaternion(qSaco).add(bolsa.T);
}
// un punto del eje a la fracción u (0 arriba, 1 abajo): moverlo o cambiar su velocidad repartiendo entre T y B
function moverPuntoSaco(u, d) { const den = (1 - u) ** 2 + u ** 2; bolsa.T.addScaledVector(d, (1 - u) / den); bolsa.B.addScaledVector(d, u / den); }
function empujarPuntoSaco(u, dv) { const den = (1 - u) ** 2 + u ** 2; bolsa.vT.addScaledVector(dv, (1 - u) / den); bolsa.vB.addScaledVector(dv, u / den); }
function velPuntoSaco(u, out) { return out.copy(bolsa.vT).multiplyScalar(1 - u).addScaledVector(bolsa.vB, u); }

// cadena i tensa: no deja que su anclaje se aleje del girador más que su largo. Corrige el girador y el saco (como
// cuerpo rígido: el tirón en el borde de la tapa lo traslada y lo gira alrededor de su centro; el giro sobre su eje lo
// lleva aparte bolsa.giro)
const _A = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Vector3(), _r = new THREE.Vector3(), _ax = new THREE.Vector3(), _o = new THREE.Vector3();
function cadenaTensa(i) {
  const b = bolsa;
  anclaje(i, _A);
  _n.subVectors(_A, b.S); const l = _n.length(), e = l - L_CAD;
  if (e <= 0 || l < 1e-6) return;
  _n.divideScalar(l);                                                   // del girador al anclaje
  _c.addVectors(b.T, b.B).multiplyScalar(0.5);
  _ax.subVectors(b.T, b.B).normalize();
  _r.subVectors(_A, _c).cross(_n); _r.addScaledVector(_ax, -_r.dot(_ax));   // brazo de palanca, sin el giro sobre el eje
  const lam = e / (W_S + W_M + W_I * _r.lengthSq());
  b.S.addScaledVector(_n, lam * W_S);
  _r.multiplyScalar(-lam * W_I);                                        // giro pequeño del saco
  for (const P of [b.T, b.B]) { _o.subVectors(P, _c); P.addScaledVector(_n, -lam * W_M).add(_o.crossVectors(_r, _o)); }
}

// cadenas: el saco pesa 34 kg, así que tensas van rectas; si se aflojan (un gancho levanta el saco, o se inclina mucho)
// se comban hacia abajo lo que les sobra de largo
const metal = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.9 });
const N_CUERDA = 12, PASO_ESLABON = 0.026, HOLGURA = 0.002;
function cuerda(largo, n) { const c = { largo, p: [] }; for (let i = 0; i < n; i++) c.p.push(new THREE.Vector3()); return c; }
const cuerdas = [cuerda(L_GIRAT, 5), ...[0, 1, 2, 3].map(() => cuerda(L_CAD, N_CUERDA))];
function extremos(i, a, b) {
  if (i === 0) { a.copy(GANCHO); b.copy(bolsa.S); } else { a.copy(bolsa.S); anclaje(i - 1, b); }
}
const _cb = new THREE.Vector3();
function colocarCuerdas() {
  cuerdas.forEach((c, i) => {
    const a = _p[0], b = _p[1], n = c.p.length;
    extremos(i, a, b);
    _d.subVectors(b, a); const D = _d.length();
    // flecha de una cadena combada (parábola): largo ≈ D + 8 f² / 3D
    const f = D > 1e-4 ? Math.sqrt(Math.max(0, 3 * D * (c.largo - D - HOLGURA) / 8)) : 0;
    _cb.set(0, -1, 0); if (D > 1e-4) _cb.addScaledVector(_d, -_cb.dot(_d) / (D * D));   // abajo, perpendicular a la cuerda
    const lc = _cb.length(); if (lc > 1e-4) _cb.divideScalar(lc); else _cb.set(0, 0, 0);
    for (let k = 0; k < n; k++) { const t = k / (n - 1); c.p[k].lerpVectors(a, b, t).addScaledVector(_cb, 4 * f * t * (1 - t)); }
  });
}
orientarSaco();
saco.position.addVectors(bolsa.T, bolsa.B).multiplyScalar(0.5); saco.quaternion.copy(qSaco); saco.updateMatrixWorld(true);
colocarCuerdas();
const N_ESLABONES = cuerdas.reduce((s, c) => s + Math.ceil(c.largo * 1.3 / PASO_ESLABON), 0);
const eslabones = new THREE.InstancedMesh(new THREE.TorusGeometry(0.0105, 0.0032, 6, 12), metal, N_ESLABONES);
eslabones.castShadow = true; eslabones.frustumCulled = false;
scene.add(eslabones);
const girador = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.05, 12), metal);
scene.add(girador);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qa = new THREE.Quaternion().setFromAxisAngle(EJE_Y, Math.PI / 2), _e = new THREE.Vector3(1, 1.7, 1);
function dibujarCuerdas() {
  let idx = 0;
  for (const c of cuerdas) {
    let resto = PASO_ESLABON / 2, par = 0;
    for (let k = 0; k < c.p.length - 1 && idx < N_ESLABONES; k++) {
      const a = c.p[k], b = c.p[k + 1], l = a.distanceTo(b);
      _q.setFromUnitVectors(EJE_Y, _d.subVectors(b, a).normalize());
      while (resto <= l && idx < N_ESLABONES) {
        _p[2].copy(a).addScaledVector(_d, resto);
        const qq = par++ % 2 ? _qg.copy(_q).multiply(_qa) : _q;
        eslabones.setMatrixAt(idx++, _m.compose(_p[2], qq, _e));
        resto += PASO_ESLABON;
      }
      resto -= l;
    }
  }
  eslabones.count = idx;
  eslabones.instanceMatrix.needsUpdate = true;
  girador.position.copy(bolsa.S);
}

const REPOSO = { S: bolsa.S.clone(), T: bolsa.T.clone(), B: bolsa.B.clone() };
function sacoRoto() {
  const b = bolsa;
  return [b.S, b.T, b.B, b.vS, b.vT, b.vB].some(v => !Number.isFinite(v.x + v.y + v.z)) || !Number.isFinite(b.giro + b.vgiro + b.abolla + b.vabolla);
}
function restricciones() {
  const b = bolsa;
  distancia(GANCHO, 0, b.S, W_S, L_GIRAT, 1);
  distancia(b.T, W_T, b.B, W_B, ALTO_SACO, 0);
  orientarSaco();
  for (let i = 0; i < 4; i++) cadenaTensa(i);
}
function simularSaco(dt) {
  const h = dt / SUB, b = bolsa, P = [b.S, b.T, b.B], V = [b.vS, b.vT, b.vB];
  // lo que el boxeador haya movido el saco (fisica) se encaja aquí con las cadenas sin darle velocidad: si se
  // corrigiera dentro de un subpaso, cada centímetro corregido serían metros por segundo y el saco saldría volando
  for (let it = 0; it < ITER * 2; it++) restricciones();
  // un fotograma sin tiempo (el primero, o dos con la misma marca) dividiría entre cero: no se simula
  for (let s = 0; s < (h > 1e-6 ? SUB : 0); s++) {
    for (let i = 0; i < 3; i++) { V[i].y -= 9.81 * h; _p[i].copy(P[i]); P[i].addScaledVector(V[i], h); }
    for (let it = 0; it < ITER; it++) restricciones();
    distancia(b.T, W_T, b.B, W_B, ALTO_SACO, 0);
    const f = Math.exp(-AIRE * h);
    for (let i = 0; i < 3; i++) V[i].subVectors(P[i], _p[i]).divideScalar(h).multiplyScalar(f);
    // giro: las cadenas retorcidas lo devuelven
    b.vgiro += -7 * b.giro * h; b.vgiro *= Math.exp(-1.5 * h); b.giro += b.vgiro * h;
    // abolladura del golpe: muelle rápido y muy amortiguado
    b.vabolla += (-900 * b.abolla - 28 * b.vabolla) * h; b.abolla += b.vabolla * h;
    orientarSaco();
  }
  if (sacoRoto()) {   // por si acaso: vuelve a colgar quieto en vez de desaparecer
    b.S.copy(REPOSO.S); b.T.copy(REPOSO.T); b.B.copy(REPOSO.B);
    for (const v of V) v.set(0, 0, 0);
    b.giro = b.vgiro = b.abolla = b.vabolla = 0;
    orientarSaco();
  }
  saco.position.addVectors(b.T, b.B).multiplyScalar(0.5);
  saco.quaternion.copy(qSaco);
  const a = THREE.MathUtils.clamp(b.abolla, -0.08, 0.12);
  cuerpoSaco.scale.set(1 - a * 0.12, 1 + a * 0.06, 1 - a * 0.12);   // casi todo el golpe se lo lleva la abolladura local
  abollarSaco(THREE.MathUtils.clamp(a * 0.55, -0.004, 0.045));
  saco.updateMatrixWorld(true);
  colocarCuerdas();
  dibujarCuerdas();
}

// anillo en el suelo: la distancia buena para el jab (se calcula con cada modelo)
const anillo = new THREE.Mesh(new THREE.RingGeometry(1, 1.03, 96), new THREE.MeshBasicMaterial({ color: 0xf0b44a, transparent: true, opacity: 0.35 }));
anillo.rotation.x = -Math.PI / 2; anillo.position.y = 0.003;
scene.add(anillo);
const marcaPies = new THREE.Mesh(new THREE.CircleGeometry(0.28, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08 }));
marcaPies.rotation.x = -Math.PI / 2; marcaPies.position.y = 0.002;
scene.add(marcaPies);

// ------------------------------------------------------------------ boxeador
const cache = {};
const jug = { pos: new THREE.Vector3(0, 0, -1.2), yaw: 0, modelo: null, root: null, mixer: null, clips: {}, huesos: {},
  idle: null, accion: null, nombre: null, claveT: 0, cancelT: 0, golpeado: true, cola: null, alcance: 0.75,
  vel: new THREE.Vector3(), dash: null, dashPedido: null, esquivaPedida: null,
  loco: { acciones: {}, pesos: {}, fase: 0, L: 0 } };


function centroGuante(lado, out) {
  const h = jug.huesos[lado + 'Hand'], fa = jug.huesos[lado + 'ForeArm'];
  const ph = h.getWorldPosition(new THREE.Vector3()), pf = fa.getWorldPosition(new THREE.Vector3());
  return out.copy(ph).add(ph.clone().sub(pf).normalize().multiplyScalar(0.08));
}

function muestrearAlcance() {
  // dónde queda el guante del jab en su impacto, hacia delante del boxeador (para el anillo del suelo)
  const d = DATOS.acciones.jab, clip = jug.clips.jab;
  if (!clip) return;
  const m = new THREE.AnimationMixer(jug.root);
  const a = m.clipAction(clip); a.play();
  m.setTime((d.clave - d.f0) / FPS);
  jug.root.position.set(0, 0, 0); jug.root.rotation.set(0, 0, 0);
  jug.root.updateMatrixWorld(true);
  let mejor = 0;
  for (const l of ['Left', 'Right']) mejor = Math.max(mejor, centroGuante(l, new THREE.Vector3()).z);
  m.stopAllAction(); m.uncacheRoot(jug.root);
  jug.alcance = mejor - R_SACO - R_GUANTE * 0.4;
}

// desplazamiento del cuerpo (cadera, en el suelo) a lo largo de cada paso, con el boxeador en el origen mirando a +Z
function muestrearPasos() {
  jug.pasos = {};
  for (const n of PASOS) {
    const clip = jug.clips[n]; if (!clip) continue;
    const m = new THREE.AnimationMixer(jug.root); m.clipAction(clip).play();
    jug.root.position.set(0, 0, 0); jug.root.rotation.set(0, 0, 0);
    const t = [], x = [], z = []; let h0 = null;
    const N = Math.round(clip.duration * FPS);
    for (let i = 0; i <= N; i++) {
      const tt = Math.min(i / FPS, clip.duration);
      m.setTime(tt); jug.root.updateMatrixWorld(true);
      const h = jug.huesos.Hips.getWorldPosition(new THREE.Vector3());
      if (!h0) h0 = h.clone();
      t.push(tt); x.push(h.x - h0.x); z.push(h.z - h0.z);
    }
    m.stopAllAction(); m.uncacheRoot(jug.root);
    jug.pasos[n] = { t, x, z, fin: new THREE.Vector2(x[N], z[N]) };
  }
}

async function cargar(m) {
  aviso.textContent = `Cargando ${DATOS.modelos[m].titulo}…`; aviso.hidden = false;
  if (!cache[m]) cache[m] = await leerModelo(DATOS.modelos[m].archivo);
  const g = cache[m];
  if (jug.root) { jug.mixer.stopAllAction(); scene.remove(jug.root); }
  jug.modelo = m; jug.root = g.scene;
  jug.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
  jug.clips = Object.fromEntries(g.animations.map(c => [c.name, c]));
  jug.huesos = {};
  for (const n of ['LeftHand', 'RightHand', 'LeftForeArm', 'RightForeArm', 'Head', 'Hips', 'Spine2', 'LeftLeg', 'RightLeg'])
    jug.huesos[n] = hueso(jug.root, n);
  for (const k in previa) delete previa[k];
  for (const k in contacto) delete contacto[k];
  muestrearAlcance();
  muestrearPasos();
  scene.add(jug.root);
  jug.mixer = new THREE.AnimationMixer(jug.root);
  jug.mixer.addEventListener('finished', terminada);
  // parado: en guardia. Q hace un ballesteo (un rebote sobre las puntas, sin desplazarse) y vuelve a la guardia
  if (jug.clips.ballesteo) jug.clips.ballesteo = enSitio(jug.clips.ballesteo);
  jug.guardia = jug.mixer.clipAction(jug.clips.guardia);
  jug.idle = jug.guardia;
  jug.idle.play();
  // andando: los cuatro pasos en el sitio, siempre en marcha con peso 0; el bucle les pone tiempo y peso
  jug.loco = { acciones: {}, pesos: {}, fase: 0, L: 0 };
  for (const n of PASOS) {
    if (!jug.clips[n]) continue;
    const a = jug.mixer.clipAction(enSitio(jug.clips[n]));
    a.play(); a.timeScale = 0; a.setEffectiveWeight(0);
    jug.loco.acciones[n] = a; jug.loco.pesos[n] = 0;
  }
  jug.vel.set(0, 0, 0); jug.dash = null;
  jug.accion = null; jug.cola = null; jug.golpeado = true;
  anillo.geometry.dispose();
  anillo.geometry = new THREE.RingGeometry(jug.alcance - 0.015, jug.alcance + 0.015, 96);
  document.querySelectorAll('.modelos button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.modelo === m)));
  aviso.hidden = true;
  lanzar('saludo');   // entrada
}

function lanzar(nombre) {
  const clip = jug.clips[nombre]; if (!clip) return;
  const a = jug.mixer.clipAction(clip);
  const prev = jug.accion || jug.idle;
  const esquiva = ESQUIVAS.includes(nombre);
  a.reset(); a.weight = 1; a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true;
  a.timeScale = nombre === 'saludo' ? 1 : esquiva ? VEL_ESQUIVA : VEL_ANIM;
  a.play();
  if (prev !== a) a.crossFadeFrom(prev, esquiva ? 0.06 : jug.accion ? 0.14 : 0.1, false);
  const d = DATOS.acciones[nombre];
  jug.accion = a; jug.nombre = nombre; jug.cola = null;
  jug.claveT = (d.clave - d.f0) / FPS;
  jug.cancelT = GOLPES[nombre] ? jug.claveT + 7 / FPS : clip.duration * 0.8;
  jug.golpeado = !GOLPES[nombre];
  if (GOLPES[nombre]) setTimeout(aireSonido, Math.max(0, (jug.claveT / VEL_ANIM - 0.12) * 1000));
}

function terminada(e) {
  if (e.action !== jug.accion) return;
  if (jug.cola) { lanzar(jug.cola); return; }
  jug.idle.reset(); jug.idle.play();
  jug.idle.crossFadeFrom(jug.accion, 0.2, false);
  jug.accion = null;
}

function pedir(nombre, abajo) {
  if (abajo || cuerpoTactil) nombre = bajo(nombre);
  if (!jug.mixer || !jug.clips[nombre]) return;
  ctx();
  if (!jug.accion) lanzar(nombre);
  else jug.cola = nombre;
}

// ------------------------------------------------------------------ golpe contra el saco
const est = { golpes: 0, combo: 0, mejor: 0, ultimo: -9, tiempos: [] };
const $ = id => document.getElementById(id);
let temblor = 0;

function ejeSaco() {
  const arriba = new THREE.Vector3(0, ALTO_SACO / 2, 0), abajo = new THREE.Vector3(0, -ALTO_SACO / 2, 0);
  saco.localToWorld(arriba); saco.localToWorld(abajo);
  return [arriba, abajo];
}

// ------------------------------------------------------------------ física: el cuerpo (esferas en los huesos) contra el saco
// El saco es una cápsula colgada (péndulo). Si una esfera se mete, el saco se aparta lo que se ha metido y recibe
// un impulso con la velocidad del choque; si es el cuerpo (no los brazos), el boxeador también retrocede.
const ESFERAS = [['gL', 0.09, 'guante'], ['gR', 0.09, 'guante'], ['aL', 0.055, 'brazo'], ['aR', 0.055, 'brazo'],
  ['cab', 0.12, 'cuerpo'], ['pecho', 0.17, 'cuerpo'], ['cadera', 0.16, 'cuerpo'], ['rL', 0.08, 'cuerpo'], ['rR', 0.08, 'cuerpo']];
const previa = {}, contacto = {};   // contacto: la esfera ya estaba dentro del saco el fotograma anterior
function posEsferas() {
  const w = n => jug.huesos[n].getWorldPosition(new THREE.Vector3());
  return {
    gL: centroGuante('Left', new THREE.Vector3()), gR: centroGuante('Right', new THREE.Vector3()),
    aL: w('LeftForeArm').lerp(w('LeftHand'), 0.5), aR: w('RightForeArm').lerp(w('RightHand'), 0.5),
    cab: w('Head').add(new THREE.Vector3(0, 0.09, 0)), pecho: w('Spine2'), cadera: w('Hips'), rL: w('LeftLeg'), rR: w('RightLeg'),
  };
}

function fisica(dt, ahora) {
  const [a, b] = ejeSaco(), ab = b.clone().sub(a);
  const P = posEsferas();
  const empuje = new THREE.Vector3();
  let golpe = null;
  for (const [n, r, tipo] of ESFERAS) {
    const c = P[n], v = previa[n] ? c.clone().sub(previa[n]).divideScalar(Math.max(dt, 1e-3)) : new THREE.Vector3();
    previa[n] = c.clone();
    const t = THREE.MathUtils.clamp(c.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
    const q = a.clone().addScaledVector(ab, t);
    const d = c.clone().sub(q).setY(0), dist = d.length(), prof = R_SACO + r - dist;
    if (prof <= 0 || dist < 1e-4) { contacto[n] = false; continue; }
    const nuevo = !contacto[n]; contacto[n] = true;
    const nrm = d.divideScalar(dist);                                       // del eje del saco hacia la esfera
    const vSaco = velPuntoSaco(t, new THREE.Vector3());
    const vn = v.clone().sub(vSaco).dot(nrm);                               // < 0: entra en el saco
    // el guante se hunde en el cuero (la abolladura) en vez de arrastrar el saco todo lo que entra
    const parteSaco = tipo === 'guante' ? 0.3 : 0.5;
    moverPuntoSaco(t, nrm.clone().multiplyScalar(-prof * parteSaco));
    if (tipo === 'cuerpo') empuje.addScaledVector(nrm, prof * 0.5);
    if (vn < 0 && nuevo) {
      // un empujón por choque, no uno por fotograma: un puño (unos 3 kg efectivos) contra 34 kg le deja al saco
      // como mucho ~0,9 m/s (unos 15° de vaivén); los ganchos que suben lo levantan un poco
      const imp = Math.min(-vn * (tipo === 'guante' ? 0.11 : 0.05), tipo === 'guante' ? 0.9 : 0.3);
      const dv = nrm.clone().multiplyScalar(-imp);
      if (tipo === 'guante' && v.y > 0.6) dv.y += Math.min(v.y * 0.06, 0.3);
      empujarPuntoSaco(t, dv);
      bolsa.vgiro += v.dot(new THREE.Vector3(-nrm.z, 0, nrm.x)) / R_SACO * (tipo === 'guante' ? 0.03 : 0.01);
    }
    if (vn < 0 && tipo === 'guante') {
      if (nuevo) {   // la abolladura, en el punto de la piel donde entra el guante (en ejes del saco)
        const pl = saco.worldToLocal(q.clone().addScaledVector(nrm, R_SACO));
        abollon.th = Math.atan2(pl.x, pl.z); abollon.y = THREE.MathUtils.clamp(pl.y, -ALTO_SACO / 2 + 0.05, ALTO_SACO / 2 - 0.05);
        bolsa.vabolla += Math.min(-vn, 9) * 0.35;
      }
      if (tipo === 'guante' && -vn > 1.0 && (!golpe || -vn > golpe.vel))
        golpe = { vel: -vn, p: q.clone().addScaledVector(nrm, R_SACO).setY(c.y) };
    }
  }
  if (empuje.lengthSq() > 0) { jug.pos.add(empuje); contraParedes(); }
  // golpe: el primer choque del guante a velocidad de golpe durante un golpe
  if (jug.accion && GOLPES[jug.nombre] && !jug.golpeado) {
    if (golpe) { jug.golpeado = true; registrarGolpe(golpe, ahora); }
    else if (jug.accion.time > jug.claveT + 6 / FPS) {
      jug.golpeado = true;
      const g = P.gL.distanceTo(P.cab) > P.gR.distanceTo(P.cab) ? P.gL : P.gR;
      const t = THREE.MathUtils.clamp(g.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
      const dist = g.clone().sub(a.clone().addScaledVector(ab, t)).setY(0).length() - R_SACO;
      flotante(g, dist < 0.4 ? 'Corto' : 'Al aire', 'fallo');
    }
  }
}

// cuerdas: el boxeador no sale del ring; si anda o el saco lo empuja contra ellas, se queda pegado
function contraParedes() {
  jug.pos.x = THREE.MathUtils.clamp(jug.pos.x, -LIM, LIM); jug.pos.z = THREE.MathUtils.clamp(jug.pos.z, -LIM, LIM);
}

function registrarGolpe(g, ahora) {
  const [, texto] = GOLPES[jug.nombre];
  const f = THREE.MathUtils.clamp(g.vel / 3, 0.4, 2);
  chispa(g.p, f);
  golpeSonido(f);
  temblor = sinMov ? 0 : 0.035 * f;
  est.golpes++; est.combo = ahora - est.ultimo < 1.6 ? est.combo + 1 : 1; est.ultimo = ahora;
  est.mejor = Math.max(est.mejor, est.combo); est.tiempos.push(ahora);
  flotante(g.p, est.combo >= 3 ? `${texto} ×${est.combo}` : texto, f >= 1.3 ? 'fuerte' : '');
}

function flotante(p, texto, clase) {
  const v = p.clone().project(camera);
  const el = document.createElement('div');
  el.className = 'texto-golpe ' + clase; el.textContent = texto;
  el.style.left = `${(v.x * 0.5 + 0.5) * innerWidth}px`; el.style.top = `${(-v.y * 0.5 + 0.5) * innerHeight}px`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 850);
}

// ------------------------------------------------------------------ controles
const teclas = new Set();
let cuerpoTactil = false, esquivaTactil = false;
const toque = { code: null, t: 0 };   // doble toque de una dirección = paso rápido
addEventListener('keydown', e => {
  if (e.repeat) return;
  teclas.add(e.code);
  if (DIRS[e.code]) {
    const t = e.timeStamp;   // la hora del evento, no la de cuando se atiende: un fotograma lento no rompe el doble toque
    if (toque.code === e.code && t - toque.t < 280) { jug.dashPedido = DIRS[e.code]; toque.code = null; }
    else { toque.code = e.code; toque.t = t; }
    e.preventDefault();
  }
  if (e.code === 'Space') e.preventDefault();
  const n = TECLAS[e.code];
  if (!n) return;
  e.preventDefault();
  pedir(n, e.shiftKey);
});
addEventListener('keyup', e => teclas.delete(e.code));
addEventListener('blur', () => teclas.clear());

const pal = { x: 0, y: 0, id: null };
const palanca = $('palanca'), bolita = palanca.querySelector('i');
palanca.addEventListener('pointerdown', e => { pal.id = e.pointerId; pal.t0 = performance.now(); pal.dash = false; palanca.setPointerCapture(e.pointerId); moverPalanca(e); });
palanca.addEventListener('pointermove', e => { if (e.pointerId === pal.id) moverPalanca(e); });
const soltar = e => { if (e.pointerId !== pal.id) return; pal.id = null; pal.x = pal.y = 0; bolita.style.transform = ''; };
palanca.addEventListener('pointerup', soltar); palanca.addEventListener('pointercancel', soltar);
function moverPalanca(e) {
  const r = palanca.getBoundingClientRect();
  let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
  const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
  pal.x = x; pal.y = y;
  // un golpe seco de la palanca hasta el borde, justo al tocar, es el paso rápido
  if (!pal.dash && Math.hypot(x, y) > 0.92 && performance.now() - pal.t0 < 150) { pal.dash = true; jug.dashPedido = [-y, x]; }
  bolita.style.transform = `translate(${x * 38}px, ${y * 38}px)`;
}
{
  const b = $('esquiva'), on = v => e => { e.preventDefault(); esquivaTactil = v; b.classList.toggle('activo', v); };
  b.addEventListener('pointerdown', on(true)); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, on(false));
}
document.querySelectorAll('.boton[data-golpe]').forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); pedir(b.dataset.golpe); }));
$('cuerpo').addEventListener('pointerdown', e => {
  e.preventDefault(); cuerpoTactil = !cuerpoTactil;
  e.currentTarget.classList.toggle('activo', cuerpoTactil); e.currentTarget.setAttribute('aria-pressed', String(cuerpoTactil));
});
document.querySelectorAll('.modelos button').forEach(b => b.addEventListener('click', () => { if (b.dataset.modelo !== jug.modelo) cargar(b.dataset.modelo); b.blur(); }));
$('sonido').addEventListener('click', e => {
  sonido.on = !sonido.on; e.currentTarget.textContent = `Sonido: ${sonido.on ? 'sí' : 'no'}`;
  e.currentTarget.setAttribute('aria-pressed', String(sonido.on)); e.currentTarget.blur();
});

// ------------------------------------------------------------------ bucle
function tamano() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', tamano); tamano();

const reloj = new THREE.Clock();
const camPos = new THREE.Vector3(0, 1.8, -4), camMira = new THREE.Vector3(0, 1.2, 0);
function bucle() {
  const dt = Math.min(reloj.getDelta(), 0.05), ahora = reloj.elapsedTime;
  // movimiento: siempre mirando al saco (delante/atrás se acerca o se aleja, los lados lo rodean)
  const haciaSaco = new THREE.Vector3(-jug.pos.x, 0, -jug.pos.z);
  const dist = haciaSaco.length(); const fw = haciaSaco.clone().divideScalar(dist || 1);
  const der = new THREE.Vector3(-fw.z, 0, fw.x);
  let av = (teclas.has('KeyW') || teclas.has('ArrowUp') ? 1 : 0) - (teclas.has('KeyS') || teclas.has('ArrowDown') ? 1 : 0) - pal.y;
  let la = (teclas.has('KeyD') || teclas.has('ArrowRight') ? 1 : 0) - (teclas.has('KeyA') || teclas.has('ArrowLeft') ? 1 : 0) + pal.x;
  const mag = Math.min(1, Math.hypot(av, la));
  const dmin = R_SACO + 0.36;
  const gatillo = teclas.has('Space') || esquivaTactil;

  // esquiva de gatillo: Espacio + dirección. Se pide una vez por combinación; mientras se mantiene, se queda en su punto
  let esquiva = null;
  if (gatillo && mag > 0.4) {
    if (la < -0.4) esquiva = av < -0.4 ? 'rueda_izq' : 'esquiva_izq';
    else if (la > 0.4) esquiva = av < -0.4 ? 'rueda_der' : 'esquiva_der';
    else if (av < -0.4) esquiva = 'flexion';
  }
  if (esquiva && esquiva !== jug.esquivaPedida) pedir(esquiva);
  jug.esquivaPedida = esquiva;
  if (jug.accion && ESQUIVAS.includes(jug.nombre)) {
    if (esquiva === jug.nombre && jug.accion.time >= jug.claveT) jug.accion.timeScale = 0;
    else if (jug.accion.timeScale === 0) jug.accion.timeScale = VEL_ESQUIVA;
  }

  // pies: velocidad deseada según la dirección (más rápido hacia delante que hacia atrás) y con la fuerza de la palanca
  const libre = jug.root && !jug.accion && !gatillo;
  const deseo = new THREE.Vector3();
  if (libre && mag > 0.15) {
    const q = fw.clone().multiplyScalar(av).addScaledVector(der, la).normalize(), f = q.dot(fw);
    const vmax = f >= 0 ? THREE.MathUtils.lerp(VEL_LADO, VEL_ADELANTE, f) : THREE.MathUtils.lerp(VEL_LADO, VEL_ATRAS, -f);
    deseo.copy(q).multiplyScalar(vmax * mag);
  }
  jug.vel.lerp(deseo, 1 - Math.exp(-dt * (deseo.lengthSq() > jug.vel.lengthSq() ? ACEL : FRENO)));
  // paso rápido: un impulso corto en la dirección del doble toque, que se apaga solo
  if (jug.dashPedido) {
    const [da, dl] = jug.dashPedido; jug.dashPedido = null;
    if (libre) jug.dash = { dir: fw.clone().multiplyScalar(da).addScaledVector(der, dl).normalize(), t: 0 };
  }
  const v = jug.vel.clone();
  if (jug.dash) {
    jug.dash.t += dt; const u = jug.dash.t / DASH_T;
    if (u >= 1 || jug.accion) jug.dash = null; else v.addScaledVector(jug.dash.dir, DASH_VEL * (1 - u) * (1 - u));
  }
  jug.pos.addScaledVector(v, dt);
  // rodeando (solo lateral) se mantiene la distancia: si no, la tangente lo iría alejando del saco
  if (Math.abs(av) < 0.2 && Math.abs(la) > 0.2 && !jug.dash) {
    const d = Math.hypot(jug.pos.x, jug.pos.z); if (d > 1e-3) { jug.pos.x *= dist / d; jug.pos.z *= dist / d; }
  }
  const dn = Math.hypot(jug.pos.x, jug.pos.z);
  if (dn < dmin && dn > 1e-4) { jug.pos.x *= dmin / dn; jug.pos.z *= dmin / dn; }
  contraParedes();
  // siempre de cara al saco
  {
    const yaw = Math.atan2(-jug.pos.x, -jug.pos.z);
    let dy = yaw - jug.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    jug.yaw += dy * Math.min(1, dt * 12);
  }
  const d2 = Math.hypot(jug.pos.x, jug.pos.z);

  // animación de los pies: mezcla de los cuatro pasos según hacia dónde va, al ritmo de su velocidad
  if (jug.root) {
    const lo = jug.loco, rap = v.length();
    const Lobj = !jug.accion && rap > 0.05 ? Math.min(1, rap / 0.35) : 0;
    if (lo.L < 0.02 && Lobj > 0) lo.fase = 0;   // cada arranque empieza el paso desde la guardia
    lo.L += (Lobj - lo.L) * (1 - Math.exp(-dt * 14));
    if (rap > 1e-3) {
      const dir = v.clone().divideScalar(rap);
      let suma = 0; const w = {};
      for (const n in lo.acciones) { const k = Math.max(0, aMundo(jug.pasos[n].fin, jug.yaw).normalize().dot(dir)); w[n] = k * k; suma += w[n]; }
      for (const n in lo.acciones) lo.pesos[n] += ((suma ? w[n] / suma : 0) - lo.pesos[n]) * (1 - Math.exp(-dt * 12));
    }
    let largo = 0;
    for (const n in lo.acciones) largo += lo.pesos[n] * jug.pasos[n].fin.length();
    const ciclo = THREE.MathUtils.clamp(largo / Math.max(rap, 0.1), T_CICLO_MIN, T_CICLO_MAX);
    lo.fase = (lo.fase + dt / ciclo) % 1;
    for (const n in lo.acciones) {
      const a = lo.acciones[n];
      a.time = lo.fase * a.getClip().duration;
      a.setEffectiveWeight(lo.L * lo.pesos[n]);
    }
    if (!jug.accion) jug.idle.setEffectiveWeight(1 - lo.L);
  }

  if (jug.root) {
    jug.root.position.copy(jug.pos);
    jug.root.rotation.y = jug.yaw;
    if (jug.accion && jug.cola && jug.accion.time >= jug.cancelT) lanzar(jug.cola);
    jug.mixer.update(dt);
    jug.root.updateMatrixWorld(true);
    fisica(dt, ahora);
    marcaPies.position.set(jug.pos.x, 0.002, jug.pos.z);
    const enRango = Math.abs(d2 - jug.alcance) < 0.12;
    marcaPies.material.color.set(enRango ? 0x5fca7e : 0xffffff); marcaPies.material.opacity = enRango ? 0.3 : 0.08;
    const di = $('distancia');
    di.textContent = `distancia ${d2.toFixed(2)} m · jab ${jug.alcance.toFixed(2)} m`;
    di.classList.toggle('bien', enRango);
  }

  // saco y cadenas
  simularSaco(dt);
  moverPolvo(ahora, dt);

  for (let i = chispas.length - 1; i >= 0; i--) {
    const c = chispas[i]; c.t += dt; const u = c.t / c.max;
    c.s.scale.setScalar(0.05 + u * 0.45); c.s.material.opacity = 1 - u;
    if (u >= 1) { scene.remove(c.s); c.s.material.dispose(); chispas.splice(i, 1); }
  }

  // cámara detrás del boxeador, algo a su derecha, mirando entre él y el saco
  const objetivo = jug.pos.clone().addScaledVector(fw, -2.5).addScaledVector(der, 0.85).setY(1.85);
  const tope = R_TELON - 5;   // la cámara puede salir de las cuerdas, pero no acercarse al telón: si se pasa, sube un poco
  const fuera = Math.max(0, Math.abs(objetivo.x) - tope, Math.abs(objetivo.z) - tope);
  objetivo.x = THREE.MathUtils.clamp(objetivo.x, -tope, tope); objetivo.z = THREE.MathUtils.clamp(objetivo.z, -tope, tope); objetivo.y += fuera * 0.5;
  camPos.lerp(objetivo, 1 - Math.exp(-dt * 5));
  camMira.lerp(jug.pos.clone().lerp(new THREE.Vector3(0, 0, 0), 0.55).setY(1.2), 1 - Math.exp(-dt * 6));
  camera.position.copy(camPos);
  if (temblor > 0) { camera.position.x += (Math.random() - 0.5) * temblor; camera.position.y += (Math.random() - 0.5) * temblor; temblor *= Math.exp(-dt * 18); if (temblor < 1e-3) temblor = 0; }
  camera.lookAt(camMira);
  cuerdasSegunCamara(camera.position, dt);

  // marcador
  if (ahora - est.ultimo > 1.6 && est.combo) est.combo = 0;
  while (est.tiempos.length && ahora - est.tiempos[0] > 60) est.tiempos.shift();
  $('golpes').textContent = est.golpes; $('combo').textContent = est.combo; $('mejor').textContent = est.mejor;
  $('ritmo').textContent = est.tiempos.length;

  renderer.render(scene, camera);
  requestAnimationFrame(bucle);
}

const inicial = 'fuerte';   // el modelo del juego: Fuerte
bucle();
cargar(inicial).catch(err => fallo('No se pudo cargar el modelo: ' + err.message));
