// Reglas de seguridad del sitio. GitHub Pages no deja poner cabeceras, así que la política de contenido (CSP) va como
// etiqueta <meta> en la página publicada: solo corre código del propio sitio y solo se conecta a lo que la app usa.

/** Política de seguridad del contenido de la página publicada. */
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",          // el lector de fotos (OCR) usa WebAssembly
  "worker-src 'self' blob:",
  "connect-src 'self' https://api.anthropic.com https://cdn.jsdelivr.net", // modo IA (opcional) y modelo de idioma del OCR
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

/** true si el enlace va a una página del SII (https://www.sii.cl/… o https://sii.cl/…). */
export const enlaceSII = (url: string): boolean => /^https:\/\/(www\.)?sii\.cl(\/|$)/.test(url);
