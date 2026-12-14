// Gastos con boleta: compras pagadas con boleta, voucher o ticket (sin factura, sin crédito fiscal).
// Equivale a la hoja "Boletas" (tblBoletas) del Excel: comercio, medio de pago, categoría y el archivo de respaldo.
// La foto o el PDF se lee con reconocimiento de texto; lo que no se entienda queda para completarlo a mano.
import { parseFecha, parseMonto } from './texto';
import { formatearRUT, rutValido, limpiarRUT } from './rut';

export type MedioPago = 'Efectivo' | 'Débito' | 'Crédito' | 'Transferencia' | 'Otro';
export const MEDIOS_PAGO: MedioPago[] = ['Efectivo', 'Débito', 'Crédito', 'Transferencia', 'Otro'];
export type TipoBoleta = 'Boleta' | 'Voucher' | 'Ticket' | 'Otro';
export const TIPOS_BOLETA: TipoBoleta[] = ['Boleta', 'Voucher', 'Ticket', 'Otro'];

export interface Boleta {
  id: string;               // fecha|RUT emisor|número|total: la misma boleta cargada dos veces no se repite
  fecha: string;            // AAAA-MM-DD
  tipo: TipoBoleta;
  numero: string;
  comercio: string;
  rutEmisor: string;
  detalle: string;
  total: number;
  medioPago: MedioPago;
  categoria: string;        // categoría de gasto del plan de cuentas ('' = por revisar)
  estado: 'VIGENTE' | 'ANULADA';
  archivo: string;
  observacion: string;
  movimiento?: string;      // clave del cargo del banco con que se pagó (si se asoció en la conciliación)
}

export const idBoleta = (b: Pick<Boleta, 'fecha' | 'rutEmisor' | 'numero' | 'total'>) =>
  `${b.fecha}|${limpiarRUT(b.rutEmisor)}|${b.numero.trim()}|${Math.round(b.total)}`;
/** Referencia de la boleta en el campo "docs" de un movimiento del banco. */
export const refBoleta = (b: Pick<Boleta, 'id'>) => `BOL|${b.id}`;

/** Arma una boleta a partir de lo que escribió el usuario (o de lo leído), con su id. */
export function nuevaBoleta(c: Partial<Boleta> & { fecha: string; total: number }): Boleta {
  const b: Boleta = {
    id: '', fecha: c.fecha, tipo: c.tipo ?? 'Boleta', numero: (c.numero ?? '').trim(), comercio: (c.comercio ?? '').trim(),
    rutEmisor: c.rutEmisor && rutValido(c.rutEmisor) ? formatearRUT(c.rutEmisor) : (c.rutEmisor ?? '').trim(),
    detalle: (c.detalle ?? '').trim(), total: Math.round(c.total), medioPago: c.medioPago ?? 'Otro', categoria: c.categoria ?? '',
    estado: c.estado ?? 'VIGENTE', archivo: c.archivo ?? '', observacion: c.observacion ?? '', movimiento: c.movimiento,
  };
  b.id = idBoleta(b);
  return b;
}

/** Observaciones de una boleta (lo que falta o no calza). Vacío = está bien. */
export function observacionesBoleta(b: Boleta, hoy = new Date().toISOString().slice(0, 10)): string[] {
  const o: string[] = [];
  if (!(b.total > 0)) o.push('Falta el total.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha)) o.push('Falta la fecha.');
  else if (b.fecha > hoy) o.push('La fecha es posterior a hoy.');
  if (!b.comercio) o.push('Falta el comercio.');
  if (b.rutEmisor && !rutValido(b.rutEmisor)) o.push('El RUT del comercio no es válido.');
  if (!b.categoria || b.categoria === 'Por revisar') o.push('Falta la categoría del gasto.');
  if (b.medioPago === 'Otro') o.push('Falta el medio de pago.');
  return o;
}

// ------------------------------------------------------------------ lectura de una foto o PDF de la boleta

const MESES_TXT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const RUT_RE = /\b(\d{1,2}\.?\d{3}\.?\d{3}\s?-\s?[\dkK])\b/g, UN_RUT = /\d{1,2}\.?\d{3}\.?\d{3}\s?-\s?[\dkK]/;

function fechaEnTexto(t: string): string {
  const m = t.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d|\d\d)\b/) ?? null;
  if (m) { const f = parseFecha(`${m[1]}/${m[2]}/${m[3].length === 2 ? '20' + m[3] : m[3]}`); if (f) return f; }
  const iso = t.match(/\b(20\d\d)-(\d{2})-(\d{2})\b/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const txt = t.match(/\b(\d{1,2})\s*(?:de\s+)?([a-záéíóú]{3,})\.?\s*(?:de[l]?\s+)?(20\d\d)\b/i);
  if (txt) { const i = MESES_TXT.indexOf(txt[2].slice(0, 3).toLowerCase()); if (i >= 0) return `${txt[3]}-${String(i + 1).padStart(2, '0')}-${txt[1].padStart(2, '0')}`; }
  return '';
}

/** Medio de pago que se lee en la boleta o el voucher. */
export function medioEnTexto(t: string): MedioPago {
  const n = t.toLowerCase();
  if (/efectivo|vuelto/.test(n)) return 'Efectivo';
  if (/d[eé]bito|redcompra|redbanc|tarjeta de d/.test(n)) return 'Débito';
  if (/cr[eé]dito|visa|master\s?card|amex|american express|cuotas/.test(n)) return 'Crédito';
  if (/transferencia/.test(n)) return 'Transferencia';
  return 'Otro';
}

/** Lee una boleta desde el texto de su foto o PDF. Devuelve la boleta (con lo que se pudo entender) y lo que falta. */
export function leerBoleta(texto: string, archivo: string): { boleta: Boleta | null; faltan: string[] } {
  const lineas = texto.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const n = texto.toLowerCase();
  const tipo: TipoBoleta = /voucher|comprobante de (venta|pago)/.test(n) ? 'Voucher' : /boleta/.test(n) ? 'Boleta' : /ticket/.test(n) ? 'Ticket' : 'Otro';
  const ruts = [...texto.matchAll(RUT_RE)].map(m => formatearRUT(m[1].replace(/\s/g, ''))).filter(rutValido);
  const rutEmisor = ruts[0] ?? '';
  const numero = texto.match(/(?:boleta(?:\s+electr[oó]nica)?|folio|n[°ºo]\.?|nro\.?)\s*(?:n[°ºo]\.?)?\s*[:#]?\s*(\d{3,12})\b/i)?.[1] ?? '';
  // Comercio: la primera línea con nombre (no un título del documento, un RUT, una dirección ni un número)
  const titulo = /^(boleta|voucher|comprobante|ticket|r\.?u\.?t|giro|direcci|fecha|total|sii|s\.i\.i|n[°ºo]|folio)/i;
  const comercio = lineas.find(l => /[a-záéíóúñ]{3,}/i.test(l) && !titulo.test(l) && !UN_RUT.test(l) && !/^\d/.test(l)) ?? '';
  // Total: la línea "TOTAL" (no subtotal) con el monto más alto; si no hay, el monto con $ más alto
  let total = 0, conLineaTotal = false;
  for (const l of lineas) if (/\btotal\b/i.test(l) && !/sub\s*total/i.test(l)) {
    conLineaTotal = true;
    const montos = [...l.matchAll(/\$?\s*(\d{1,3}(?:[.,]\d{3})+|\d+)(?![\d/])/g)].map(m => parseMonto(m[1].replace(/,/g, '.')));
    for (const v of montos) if (v > total) total = v;
  }
  if (!total) for (const m of texto.matchAll(/\$\s*(\d{1,3}(?:[.,]\d{3})+|\d{3,})/g)) total = Math.max(total, parseMonto(m[1].replace(/,/g, '.')));
  const fecha = fechaEnTexto(texto);
  // Detalle: las líneas de productos (texto con un monto), sin totales, impuestos ni pago; sirve para sugerir la categoría
  const noItem = /\b(sub\s*total|total|neto|iva|exento|vuelto|efectivo|cambio|tarjeta|d[eé]bito|cr[eé]dito|redcompra|propina|descuento|saldo|pago|r\.?u\.?t|fecha|boleta|folio)\b/i;
  const detalle = lineas.filter(l => /[a-záéíóúñ]{3,}/i.test(l) && /\d/.test(l) && !noItem.test(l) && !UN_RUT.test(l) && l !== comercio)
    .map(l => l.replace(/\$?\s*\d[\d.,]*\s*$/, '').trim()).filter(Boolean).join(', ').slice(0, 120);
  const faltan = [!fecha && 'la fecha', !total && 'el total', !comercio && 'el comercio'].filter(Boolean) as string[];
  if (!total && !fecha) return { boleta: null, faltan };
  // Avisos de la lectura: un total que no salió de la línea TOTAL, o un papel que dice ser factura (da crédito fiscal)
  const avisos = ['Leída de la imagen: revisa las cifras.'];
  if (total && !conLineaTotal) avisos.push('No se encontró la línea TOTAL: el total es el monto más alto con $, confírmalo.');
  if (/factura/i.test(texto) && !/boleta/i.test(texto)) avisos.push('El papel dice "factura": si lo es, cárgala en compras para usar el crédito fiscal del IVA.');
  const boleta = nuevaBoleta({ fecha, total, tipo, numero, comercio: comercio.slice(0, 80), rutEmisor, detalle, medioPago: medioEnTexto(texto), archivo,
    observacion: avisos.join(' ') });
  return { boleta, faltan };
}

/** Agrega boletas nuevas sin repetir las que ya están (mismo id). */
export function agregarBoletas(actuales: Boleta[], nuevas: Boleta[]): { boletas: Boleta[]; agregadas: number } {
  const ya = new Set(actuales.map(b => b.id));
  const sumar = nuevas.filter(b => !ya.has(b.id) && (ya.add(b.id), true));
  return { boletas: [...actuales, ...sumar], agregadas: sumar.length };
}

/** Totales por categoría y por medio de pago (boletas vigentes). */
export function resumenBoletas(boletas: Boleta[], periodo = '') {
  const vig = boletas.filter(b => b.estado === 'VIGENTE' && (!periodo || b.fecha.startsWith(periodo)));
  const porCategoria = new Map<string, number>(), porMedio = new Map<string, number>();
  for (const b of vig) {
    const c = b.categoria || 'Por revisar';
    porCategoria.set(c, (porCategoria.get(c) ?? 0) + b.total);
    porMedio.set(b.medioPago, (porMedio.get(b.medioPago) ?? 0) + b.total);
  }
  return { n: vig.length, total: vig.reduce((s, b) => s + b.total, 0), porCategoria: [...porCategoria].sort((a, b) => b[1] - a[1]), porMedio: [...porMedio] };
}
