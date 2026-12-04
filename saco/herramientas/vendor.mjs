// Copia a saco/vendor/ lo que la página necesita en el navegador, sin CDN: three (la misma versión que
// package.json), GLTFLoader y el decodificador de meshopt (del mismo paquete meshoptimizer que codifica el .glb).
// Uso (desde saco/herramientas):  npm install  y luego  npm run vendor
import { cp } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const nm = path.join(aqui, 'node_modules');
const vendor = path.resolve(aqui, '../vendor');
const copias = [
  ['three/build/three.module.min.js', 'three/build/three.module.min.js'],
  ['three/examples/jsm/loaders/GLTFLoader.js', 'three/addons/loaders/GLTFLoader.js'],
  ['three/examples/jsm/utils/BufferGeometryUtils.js', 'three/addons/utils/BufferGeometryUtils.js'],
  ['three/LICENSE', 'three/LICENSE'],
  ['meshoptimizer/meshopt_decoder.mjs', 'meshoptimizer/meshopt_decoder.mjs'],
  ['meshoptimizer/LICENSE.md', 'meshoptimizer/LICENSE.md'],
];
for (const [de, a] of copias) {
  await cp(path.join(nm, de), path.join(vendor, a));
  console.log(`vendor/${a}`);
}
