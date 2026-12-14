import { describe, expect, it } from 'vitest';
import { CSP, enlaceSII } from './seguridad';
import { esClaveApp } from '../almacen';

describe('seguridad del sitio', () => {
  it('la política solo deja correr código del propio sitio', () => {
    expect(CSP).toContain("default-src 'self'");
    expect(CSP).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(CSP).not.toMatch(/script-src[^;]*'unsafe-eval'(?!.*wasm)/);
    expect(CSP).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(CSP).toContain("object-src 'none'");
  });

  it('acepta solo enlaces de noticias que van al SII', () => {
    expect(enlaceSII('https://www.sii.cl/normativa_legislacion/circulares/2026/circu50.pdf')).toBe(true);
    expect(enlaceSII('https://sii.cl/algo')).toBe(true);
    expect(enlaceSII('http://www.sii.cl/algo')).toBe(false);
    expect(enlaceSII('https://www.sii.cl.otro.com/x')).toBe(false);
    expect(enlaceSII('https://falso-sii.cl/x')).toBe(false);
    expect(enlaceSII('javascript:alert(1)')).toBe(false);
    expect(enlaceSII('no es un enlace')).toBe(false);
    expect(enlaceSII('https://www.sii.cl@otro.com/x')).toBe(false);
  });

  it('borrar todo toca solo las claves de la app', () => {
    for (const k of ['ctp.empresas', 'ctp.77.777.777-7.documentos', 'ctp.tasaMora', 'ctp-borrar-todo', 'riffo-ia-clave']) expect(esClaveApp(k)).toBe(true);
    for (const k of ['otra-app', 'theme', 'ctpx']) expect(esClaveApp(k)).toBe(false);
  });
});
