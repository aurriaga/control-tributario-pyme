// Formulario 22 (declaración anual de impuesto a la renta): lectura del PDF del SII.
// Se leen el año tributario, el folio, el RUT y cada línea "código   glosa   valor" con la glosa tal como viene en el
// propio formulario. La app no les da un significado fijo a los códigos (cambian de un año a otro); solo compara los
// PPM pagados en los F29 del año comercial con la línea de PPM que el propio F22 declare.
import { parseMonto } from './texto';
import { formatearRUT, rutValido } from './rut';
import { f29PorPeriodo, type F29 } from './f29';

export interface LineaF22 { codigo: string; glosa: string; valor: number }
export interface F22 {
  anioTributario: string;       // AAAA (el año comercial es el anterior)
  folio: string;
  rut: string;
  fechaPresentacion: string;    // dd/mm/aaaa
  tipo: 'Primitiva' | 'Rectificatoria' | '';
  lineas: LineaF22[];
  codigos: Record<string, number>;
  archivo: string;
}

/** Lee un F22 desde el texto de su PDF. null si no se encuentra el año tributario ni ningún código. */
export function leerF22(texto: string, archivo: string): F22 | null {
  const at = texto.match(/a[ñn]o\s+tributario\s*(?:\[\d+\])?\s*[:.]?\s*(20\d\d)/i)?.[1] ?? archivo.match(/(?:^|[_\s-])(20\d\d)(?:[_\s.-]|$)/)?.[1] ?? '';
  const folio = texto.match(/\[07\]\s*(\d+)/)?.[1] ?? texto.match(/folio\s*(?:n[°ºo])?\s*[:.]?\s*(\d{4,})/i)?.[1] ?? '';
  const rutTxt = texto.match(/\[03\]\s*([\d.]+-[\dkK])/)?.[1] ?? texto.match(/r\.?u\.?t\.?\s*[:.]?\s*(\d{1,2}\.?\d{3}\.?\d{3}-[\dkK])/i)?.[1] ?? '';
  const lineas: LineaF22[] = [], codigos: Record<string, number> = {};
  for (const l of texto.split('\n')) {
    const m = l.match(/^\s*(\d{1,4})\s{2,}(.*?[A-Za-zÁÉÍÓÚÑáéíóúñ].*?)\s{2,}(-?[\d.]+(?:,\d+)?)\s*$/);
    if (!m || m[1] in codigos) continue;
    const v = parseMonto(m[3]);
    codigos[m[1]] = v; lineas.push({ codigo: m[1], glosa: m[2].replace(/\s{2,}/g, ' ').trim(), valor: v });
  }
  if (!at && !lineas.length) return null;
  const fechas = texto.match(/\b\d{2}\/\d{2}\/20\d\d\b/g);
  return {
    anioTributario: at, folio, rut: rutTxt && rutValido(rutTxt) ? formatearRUT(rutTxt) : '', fechaPresentacion: fechas ? fechas[fechas.length - 1] : '',
    tipo: /rectificatoria/i.test(texto) ? 'Rectificatoria' : /primitiva/i.test(texto) ? 'Primitiva' : '', lineas, codigos, archivo,
  };
}

/** PPM del año comercial (AT − 1) pagados en los F29 (código 062) contra la línea de PPM del F22, si la trae. */
export function compararPPM(f: F22, f29s: F29[]) {
  const anio = String(Number(f.anioTributario) - 1);
  const del = [...f29PorPeriodo(f29s).values()].filter(x => x.periodo.startsWith(anio + '-'));
  const ppmF29 = del.reduce((s, x) => s + (x.codigos['062'] ?? 0), 0);
  // Primero la línea con código 36 (PPM en el F22); si no está, la primera línea cuya glosa hable de PPM.
  // Confianza media: el código puede cambiar de un año tributario a otro.
  const ppm = (l: LineaF22) => /pagos?\s+provisionales|\bppm\b/i.test(l.glosa) && l.valor > 0;
  const linea = f.lineas.find(l => l.codigo === '36' && ppm(l)) ?? f.lineas.find(ppm);
  return { anioComercial: anio, meses: del.length, ppmF29, linea, diferencia: linea ? linea.valor - ppmF29 : null };
}

/** El F22 vigente de cada año tributario: el último presentado (rectificatoria sobre primitiva). */
export function f22PorAnio(l: F22[]): F22[] {
  const clave = (f: F22) => f.fechaPresentacion.split('/').reverse().join('');
  const m = new Map<string, F22>();
  for (const f of l) { const p = m.get(f.anioTributario); if (!p || clave(f) >= clave(p)) m.set(f.anioTributario, f); }
  return [...m.values()].sort((a, b) => b.anioTributario.localeCompare(a.anioTributario));
}
