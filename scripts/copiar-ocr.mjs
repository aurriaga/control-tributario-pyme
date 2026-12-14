// Copia el lector de fotos (OCR de tesseract.js) a public/ocr para servirlo desde el propio sitio, en vez de bajar su
// código desde un CDN externo cada vez. Corre antes de `vite` y de `vite build`; public/ocr no se sube al repositorio.
import { copyFileSync, mkdirSync } from 'node:fs';

const destino = new URL('../public/ocr/', import.meta.url);
mkdirSync(destino, { recursive: true });
const archivos = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
];
for (const [origen, nombre] of archivos) copyFileSync(new URL(`../node_modules/${origen}`, import.meta.url), new URL(nombre, destino));
console.log(`OCR copiado a public/ocr (${archivos.length} archivos)`);
