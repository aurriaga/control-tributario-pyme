import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { CSP } from './src/nucleo/seguridad'

/** Agrega la política de seguridad del contenido a la página publicada (no al servidor de desarrollo, que la rompería). */
const politicaSeguridad = (): Plugin => ({
  name: 'politica-seguridad',
  apply: 'build',
  transformIndexHtml: html => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />\n    <meta name="referrer" content="strict-origin-when-cross-origin" />`),
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), politicaSeguridad()],
  base: './',
})
