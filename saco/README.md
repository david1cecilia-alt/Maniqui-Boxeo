# Saco libre

Juego 3D en el navegador: el boxeador (modelo **Fuerte**) se mueve por un ring alrededor de un saco y le pega
con las acciones de la app. Sale del artifact "Saco libre", sin el modo Versus ni el modelo Delgado. Desde aquí
se copia a boxeo-app.

![Saco libre a 1440 px](capturas/saco_1440.webp)

## Ejecutarlo

Necesita un servidor local, porque los módulos y el `.glb` no se cargan desde `file://`. Desde esta carpeta:

```
python -m http.server 8000
```

y abre <http://localhost:8000/>. three.js y el decodificador meshopt están en `vendor/` (no se usa ningún CDN;
solo las fuentes de Google Fonts, y si no cargan se usan las del sistema).

**Teclas:** `W A S D` moverte (doble toque: paso rápido) · `J` jab · `K` recto · `U` `I` crochets ·
`N` `M` ganchos · `⇧` + golpe: al cuerpo · `E` bloqueo · `L` parada · `Espacio` + dirección: esquiva
(`A`/`D` lateral, `S` flexión, `A`+`S` / `D`+`S` rueda) · `Q` ballesteo · `H` saludo.
En el móvil, palanca y botones táctiles.

## Archivos

| Qué | Dónde |
|---|---|
| Página, estilos y arranque | `index.html` |
| Escena (gimnasio, ring, luces, sonido) y carga del modelo | `comun.js` |
| El juego (movimiento, golpes, saco, marcador) | `juego.js` |
| Modelo con sus 34 animaciones (meshopt + texturas WebP) | `modelos/fuerte.glb` |
| Datos de cada acción (fotograma clave, f0, f1; 30 fps) | `modelos/acciones.json` |
| Modelo original, tal como salió de Blender (glTF con el binario en base64) | `fuentes/fuerte.json` |
| Scripts para regenerar el `.glb` y `vendor/` | `herramientas/` |
| three.js 0.160.0, GLTFLoader y decodificador meshopt (con sus licencias) | `vendor/` |

## Regenerar `fuerte.glb`

Con Node 20 o más nuevo:

```
cd herramientas
npm install
npm run convertir     # fuentes/fuerte.json -> modelos/fuerte.glb
npm run vendor        # vuelve a copiar three y el decodificador a vendor/
```

`convertir.mjs` lee el glTF, quita lo duplicado, pasa las texturas de JPEG a WebP y comprime geometría y
animaciones con meshopt. No remuestrea ni recorta nada: las animaciones conservan nombre y fotogramas. Al final
vuelve a leer el `.glb` y comprueba que las 34 animaciones tienen los mismos canales, tiempos y valores.
Tamaño: 4,6 MB (`fuerte.json`) → 1,7 MB (`fuerte.glb`).

Si cambias las versiones de `meshoptimizer` o `three` en `herramientas/package.json`, ejecuta las dos órdenes:
el decodificador de `vendor/` tiene que ser el del mismo paquete que codifica.

## Animaciones

Todas a 30 fps y empiezan en el fotograma 1 (f0 = 1). "Clave" es el fotograma del impacto o del punto máximo.

| Animación | En la app | Fotogramas | Clave |
|---|---|---|---|
| `saludo` | 0 Saludo (entrada) | 64 | 42 |
| `jab` | 1 Jab | 53 | 16 |
| `recto` | 2 Recto | 65 | 21 |
| `crochet_adelantado` | 3 Crochet adelantado | 61 | 16 |
| `crochet_trasero` | 4 Crochet trasero | 31 | 11 |
| `gancho_adelantado` | 5 Gancho adelantado | 67 | 20 |
| `gancho_trasero` | 6 Gancho trasero | 30 | 14 |
| `jab_cuerpo` | 7 Jab al cuerpo | 53 | 16 |
| `recto_cuerpo` | 8 Recto al cuerpo | 65 | 21 |
| `crochet_adelantado_cuerpo` | 9 Crochet adelantado al cuerpo | 61 | 16 |
| `crochet_trasero_cuerpo` | 10 Crochet trasero al cuerpo | 66 | 24 |
| `gancho_adelantado_cuerpo` | 11 Gancho adelantado al cuerpo | 30 | 14 |
| `gancho_trasero_cuerpo` | 12 Gancho trasero al cuerpo | 30 | 14 |
| `guardia` | 13 Guardia | 67 | 34 |
| `guardia_alt` | 13 Guardia (alternativa) | 90 | 45 |
| `bloqueo_cerrado` | 14 Bloqueo cerrado | 28 | 14 |
| `bloqueo_alto_der` | 15 Bloqueo alto derecho | 28 | 14 |
| `bloqueo_alto_izq` | 15 Bloqueo alto izquierdo | 28 | 14 |
| `bloqueo_bajo_der` | 16 Bloqueo bajo derecho | 28 | 14 |
| `bloqueo_bajo_izq` | 16 Bloqueo bajo izquierdo | 28 | 14 |
| `parada` | 17 Parada | 18 | 7 |
| `esquiva_der` | 18 Esquiva lateral derecha | 25 | 12 |
| `esquiva_izq` | 18 Esquiva lateral izquierda | 25 | 12 |
| `flexion` | 19 Flexión | 31 | 16 |
| `rueda_der` | 20 Rueda derecha | 37 | 19 |
| `rueda_izq` | 20 Rueda izquierda | 37 | 19 |
| `ballesteo` | 21 Ballesteo | 28 | 14 |
| `paso_adelante` | 22 Paso adelante | 25 | 13 |
| `paso_atras` | 23 Paso atrás | 27 | 14 |
| `paso_lateral_der` | 24 Paso lateral derecho | 25 | 13 |
| `paso_lateral_izq` | 24 Paso lateral izquierdo | 25 | 13 |
| `pivote` | 25 Pivote (ida y vuelta) | 136 | 68 |
| `pivote_der` | 25 Pivote derecha | 38 | 19 |
| `pivote_izq` | 25 Pivote izquierda | 39 | 20 |

## Licencias

El modelo (`fuentes/fuerte.json`, `modelos/fuerte.glb`) es de terceros y parte de sus animaciones viene de
Mixamo. El `.gitignore` de la raíz deja fuera los modelos y las animaciones de Mixamo porque el repo es
público: **confirma la licencia antes de subir esta carpeta**. three.js y meshoptimizer: MIT (licencias en `vendor/`).
