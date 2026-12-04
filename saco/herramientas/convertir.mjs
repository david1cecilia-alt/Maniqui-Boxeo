// Regenera saco/modelos/fuerte.glb a partir de saco/fuentes/fuerte.json.
//
// fuerte.json es un glTF 2.0 tal como sale de Blender (Khronos glTF Blender I/O), con el binario metido en base64
// en buffers[0].uri. Aquí se lee tal cual, se comprime y se guarda como GLB:
//   - texturas JPEG -> WebP (EXT_texture_webp)
//   - geometría y animaciones con meshopt (EXT_meshopt_compression + KHR_mesh_quantization)
// No se remuestrean ni se recortan las animaciones: mismos nombres y mismos fotogramas (30 fps), porque
// modelos/acciones.json usa clave/f0/f1 por fotograma. Al final se vuelve a leer el .glb y se comprueba.
//
// Uso (desde saco/herramientas):  npm install  y luego  npm run convertir
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const ENTRADA = path.resolve(aqui, '../fuentes/fuerte.json');
const SALIDA = path.resolve(aqui, '../modelos/fuerte.glb');

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

// el binario va en una URL data:, que readJSON resuelve sola
const original = await io.readJSON({ json: JSON.parse(await readFile(ENTRADA, 'utf8')), resources: {} });
const resumen = d => d.getRoot().listAnimations().map(a => {
  const ch = a.listChannels().map(c => {
    const s = c.getSampler();
    return { nodo: c.getTargetNode().getName(), ruta: c.getTargetPath(), t: Array.from(s.getInput().getArray()), v: s.getOutput() };
  });
  return { nombre: a.getName(), canales: ch };
});
const antes = resumen(original);

const doc = await io.readJSON({ json: JSON.parse(await readFile(ENTRADA, 'utf8')), resources: {} });
await doc.transform(
  dedup(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 88 }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);
await io.write(SALIDA, doc);

// comprobación: mismas animaciones, mismos tiempos y valores casi iguales (meshopt cuantiza un poco)
const despues = resumen(await io.read(SALIDA));
let error = 0;
if (antes.length !== despues.length) throw new Error(`animaciones: ${antes.length} -> ${despues.length}`);
for (const [i, a] of antes.entries()) {
  const b = despues[i];
  if (a.nombre !== b.nombre || a.canales.length !== b.canales.length) throw new Error(`animación ${a.nombre} cambió`);
  for (const [k, ca] of a.canales.entries()) {
    const cb = b.canales[k];
    if (ca.nodo !== cb.nodo || ca.ruta !== cb.ruta || ca.t.length !== cb.t.length) throw new Error(`${a.nombre}: canal ${ca.nodo}.${ca.ruta} cambió`);
    ca.t.forEach((t, j) => { if (Math.abs(t - cb.t[j]) > 1e-4) throw new Error(`${a.nombre}: tiempo ${j} cambió`); });
    const va = ca.v.getArray(), vb = cb.v.getArray();
    const na = ca.v.getNormalized(), nb = cb.v.getNormalized();
    const leer = (acc, arr, norm, j) => norm ? acc.getElement(Math.floor(j / acc.getElementSize()), [])[j % acc.getElementSize()] : arr[j];
    for (let j = 0; j < va.length; j++) error = Math.max(error, Math.abs(leer(ca.v, va, na, j) - leer(cb.v, vb, nb, j)));
  }
}
const kb = async f => ((await stat(f)).size / 1024).toFixed(0) + ' KB';
console.log(`${path.basename(ENTRADA)}: ${await kb(ENTRADA)}  ->  ${path.basename(SALIDA)}: ${await kb(SALIDA)}`);
console.log(`${despues.length} animaciones con los mismos nombres y fotogramas; diferencia máxima en los valores: ${error.toExponential(2)}`);
for (const a of despues) console.log(`  ${a.nombre.padEnd(26)} ${Math.round(Math.max(...a.canales.map(c => c.t.at(-1))) * 30) + 1} fot.`);
