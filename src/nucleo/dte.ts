// Facturas sueltas: el XML del documento tributario electrónico (DTE) que entrega el SII, el PDF de una factura y la
// carga a mano (como el formulario frmFactura del Excel). Cada factura queda como un documento más de compras o
// ventas, con la misma clave que usa el RCV: si después llega el RCV del mes, no se duplica.
// Etiquetas del XML según el formato DTE del SII (Encabezado/IdDoc, Emisor, Receptor, Totales). Confianza alta.
import type { Documento, Empresa } from './rcv';
import { formatearRUT, rutValido, limpiarRUT } from './rut';
import { parseFecha, parseMonto } from './texto';

export const TASA_IVA = 0.19;
export const TIPOS_FACTURA: [number, string][] = [[33, 'Factura electrónica'], [34, 'Factura exenta'], [46, 'Factura de compra'], [56, 'Nota de débito'], [61, 'Nota de crédito']];
const mismoRut = (a: string, b: string) => !!a && !!b && limpiarRUT(a) === limpiarRUT(b);
const esEmpresa = (rut: string, empresas: Empresa[]) => empresas.find(e => mismoRut(e.rut, rut));

export interface CamposFactura {
  libro: 'VENTA' | 'COMPRA'; tipoDoc: number; folio: number; fechaEmision: string; rutContraparte: string; razonSocial: string;
  exento: number; neto: number; iva?: number; total?: number; otrosImpuestos?: number; plazoDias?: number; fechaVencimiento?: string; observacion?: string;
}

/** Arma un documento de compras o ventas a partir de una factura (leída o escrita a mano). Si falta el IVA se calcula
 *  con la tasa general del 19% sobre el neto; si falta el total, es exento + neto + IVA + otros impuestos. */
export function documentoFactura(c: CamposFactura, empresa: string, origen: string): Documento {
  const iva = c.iva ?? Math.round(c.neto * TASA_IVA), otros = c.otrosImpuestos ?? 0;
  const total = c.total ?? c.exento + c.neto + iva + otros;
  const rut = rutValido(c.rutContraparte) ? formatearRUT(c.rutContraparte) : c.rutContraparte.trim();
  const plazo = c.plazoDias ?? (c.fechaVencimiento && c.fechaEmision ? Math.max(0, Math.round((Date.parse(c.fechaVencimiento) - Date.parse(c.fechaEmision)) / 86400000)) : 30);
  return {
    libro: c.libro, clave: c.libro === 'VENTA' ? `${empresa}|${c.tipoDoc}|${c.folio}` : `${rut}|${c.tipoDoc}|${c.folio}`, empresa, tipoDoc: c.tipoDoc, folio: c.folio,
    fechaEmision: c.fechaEmision, fechaRecepcion: '', rutContraparte: rut, razonSocial: c.razonSocial.trim().toUpperCase(), exento: c.exento, neto: c.neto, iva,
    ivaNoRecuperable: 0, otrosImpuestos: Math.max(0, total - c.exento - c.neto - iva), total, plazoDias: plazo,
    estado: c.libro === 'VENTA' ? 'POR COBRAR' : 'POR PAGAR', origen, observacion: c.observacion ?? '', periodoRCV: c.fechaEmision.slice(0, 7),
  };
}

/** Revisa los datos de una factura antes de guardarla (lo que falta o no cuadra). Vacío = se puede guardar. */
export function revisarFactura(c: CamposFactura): string[] {
  const o: string[] = [];
  if (!TIPOS_FACTURA.some(([t]) => t === c.tipoDoc)) o.push('Elige el tipo de documento.');
  if (!(c.folio > 0)) o.push('Falta el folio.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.fechaEmision)) o.push('Falta la fecha de emisión.');
  if (!rutValido(c.rutContraparte)) o.push(`El RUT del ${c.libro === 'VENTA' ? 'cliente' : 'proveedor'} no es válido.`);
  if (!c.razonSocial.trim()) o.push('Falta la razón social.');
  if (!(c.neto + c.exento > 0)) o.push('Falta el monto neto o exento.');
  if (c.tipoDoc === 34 && c.neto > 0) o.push('Una factura exenta no lleva neto afecto: usa el monto exento.');
  const iva = c.iva ?? Math.round(c.neto * TASA_IVA);
  if (c.iva !== undefined && Math.abs(iva - c.neto * TASA_IVA) > 2) o.push(`El IVA no es el 19% del neto (debería ser ${Math.round(c.neto * TASA_IVA).toLocaleString('de-DE')}).`);
  if (c.total !== undefined && c.total + 1 < c.exento + c.neto + iva) o.push('El total es menor que neto + exento + IVA.');
  return o;
}

// ------------------------------------------------------------------ XML del SII
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const sinEntidades = (s: string) => s.replace(/&(amp|lt|gt|quot|apos|#\d+);/g, (_, e: string) => (e.startsWith('#') ? String.fromCharCode(Number(e.slice(1))) : ENT[e]));
const etiqueta = (xml: string, tag: string) => { const m = xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`)); return m ? sinEntidades(m[1].trim()) : ''; };
const bloque = (xml: string, tag: string) => xml.match(new RegExp(`<${tag}[\\s>][\\s\\S]*?</${tag}>`))?.[0] ?? '';

export interface DteLeido { tipoDoc: number; folio: number; fechaEmision: string; fechaVencimiento: string; rutEmisor: string; razonEmisor: string; rutReceptor: string; razonReceptor: string;
  exento: number; neto: number; iva: number; total: number; otros: number }

/** Lee los documentos de un XML del SII (un DTE suelto o un sobre EnvioDTE con varios). */
export function leerXmlDTE(xml: string): DteLeido[] {
  const docs = [...xml.matchAll(/<(Documento|Exportaciones|Liquidacion)\b[^>]*>([\s\S]*?)<\/\1>/g)].map(m => m[2]);
  return (docs.length ? docs : [xml]).map(d => {
    const enc = bloque(d, 'Encabezado') || d, id = bloque(enc, 'IdDoc'), em = bloque(enc, 'Emisor'), re = bloque(enc, 'Receptor'), tot = bloque(enc, 'Totales');
    const n = (x: string, t: string) => parseMonto(etiqueta(x, t));
    const imp = [...tot.matchAll(/<MontoImp>([^<]*)<\/MontoImp>/g)].reduce((s, m) => s + parseMonto(m[1]), 0);
    return {
      tipoDoc: Number(etiqueta(id, 'TipoDTE')) || 0, folio: Number(etiqueta(id, 'Folio')) || 0, fechaEmision: etiqueta(id, 'FchEmis'), fechaVencimiento: etiqueta(id, 'FchVenc'),
      rutEmisor: formatearRUT(etiqueta(em, 'RUTEmisor')), razonEmisor: etiqueta(em, 'RznSoc') || etiqueta(em, 'RznSocEmisor'),
      rutReceptor: formatearRUT(etiqueta(re, 'RUTRecep')), razonReceptor: etiqueta(re, 'RznSocRecep'),
      exento: n(tot, 'MntExe'), neto: n(tot, 'MntNeto'), iva: n(tot, 'IVA'), total: n(tot, 'MntTotal'), otros: imp,
    };
  }).filter(x => x.tipoDoc && x.folio);
}

export interface FacturasLeidas { documentos: Documento[]; boletasEmitidas: number; ajenos: number; avisos: string[] }

/** Pasa los DTE leídos a documentos de compras (si la empresa es el receptor) o de ventas (si es el emisor). */
/** Libro de un documento según quién lo emite. La factura de compra (46) la emite el comprador (agente retenedor):
 *  si la emitió la empresa es una compra, y si la recibió, una venta. Fuente: SII, preguntas frecuentes de la factura
 *  de compra electrónica (001_003_6531). Confianza alta. */
export const libroDe = (tipoDoc: number, emitidaPorEmpresa: boolean): 'VENTA' | 'COMPRA' =>
  (tipoDoc === 46 ? !emitidaPorEmpresa : emitidaPorEmpresa) ? 'VENTA' : 'COMPRA';

export function dteADocumentos(dtes: DteLeido[], empresas: Empresa[], archivo: string): FacturasLeidas {
  const r: FacturasLeidas = { documentos: [], boletasEmitidas: 0, ajenos: 0, avisos: [] };
  for (const x of dtes) {
    const emisora = esEmpresa(x.rutEmisor, empresas), receptora = esEmpresa(x.rutReceptor, empresas);
    if (!emisora && !receptora) { r.ajenos++; continue; }
    const libro = libroDe(x.tipoDoc, !!emisora), empresa = (emisora ?? receptora)!.rut;
    const c: CamposFactura = { libro, tipoDoc: x.tipoDoc, folio: x.folio, fechaEmision: x.fechaEmision, fechaVencimiento: x.fechaVencimiento || undefined,
      rutContraparte: emisora ? x.rutReceptor : x.rutEmisor, razonSocial: emisora ? x.razonReceptor : x.razonEmisor,
      exento: x.exento, neto: x.neto, iva: x.iva, total: x.total || undefined, otrosImpuestos: x.otros };
    if (x.tipoDoc === 39 || x.tipoDoc === 41) { r.boletasEmitidas++; continue; }   // las boletas emitidas entran por el resumen del RCV de ventas
    const obs = revisarFactura({ ...c, iva: x.iva || undefined });
    if (obs.length) r.avisos.push(`Folio ${x.folio}: ${obs.join(' ')}`);
    r.documentos.push(documentoFactura(c, empresa, `XML ${archivo}`));
  }
  return r;
}

// ------------------------------------------------------------------ PDF de una factura (texto impreso)
const MESES_TXT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function tipoEnTexto(t: string): number {
  const n = t.toUpperCase().replace(/[ÁÉÍÓÚ]/g, c => 'AEIOU'['ÁÉÍÓÚ'.indexOf(c)]);
  if (/NOTA\s+DE\s+CREDITO/.test(n)) return 61;
  if (/NOTA\s+DE\s+DEBITO/.test(n)) return 56;
  if (/FACTURA\s+(NO\s+AFECTA\s+O\s+)?EXENTA/.test(n)) return 34;
  if (/FACTURA\s+DE\s+COMPRA/.test(n)) return 46;
  if (/FACTURA/.test(n)) return 33;
  return 0;
}
function fechaEnTexto(t: string): string {
  const ctx = t.match(/fecha\s*(?:de\s*)?emisi[oó]n\s*[:.]?\s*([^\n]{6,40})/i)?.[1] ?? '';
  for (const s of [ctx, t]) {
    const txt = s.match(/(\d{1,2})\s+de\s+([a-záéíóú]+)\s+(?:de|del)\s+(20\d\d)/i);
    if (txt) { const i = MESES_TXT.indexOf(txt[2].slice(0, 3).toLowerCase()); if (i >= 0) return `${txt[3]}-${String(i + 1).padStart(2, '0')}-${txt[1].padStart(2, '0')}`; }
    const num = s.match(/\b(\d{1,2}[/-]\d{1,2}[/-]20\d\d|20\d\d-\d{2}-\d{2})\b/);
    if (num) { const f = parseFecha(num[1]); if (f) return f; }
  }
  return '';
}
const montoTras = (t: string, re: RegExp) => { const m = t.match(re); return m ? parseMonto(m[1]) : 0; };

/** Lee una factura desde el texto de su PDF. Devuelve los campos y lo que no se pudo leer. */
export function leerFacturaTexto(texto: string, empresas: Empresa[]): { campos: CamposFactura | null; faltan: string[]; ajena: boolean; empresa: string } {
  const tipoDoc = tipoEnTexto(texto.slice(0, 3000));
  const ruts = [...new Set([...texto.matchAll(/\b(\d{1,2}\.?\d{3}\.?\d{3}\s?-\s?[\dkK])\b/g)].map(m => formatearRUT(m[1].replace(/\s/g, ''))).filter(rutValido))];
  const emisor = ruts[0] ?? '';
  const propia = ruts.find(r => esEmpresa(r, empresas));
  const emitida = !!propia && mismoRut(propia, emisor);
  const libro = libroDe(tipoDoc, emitida);
  const contraparte = emitida ? ruts.find(r => !mismoRut(r, emisor)) ?? '' : emisor;
  const folio = Number(texto.match(/(?:N[°ºo]|FOLIO)\s*[:.]?\s*(\d{1,10})\b/i)?.[1] ?? 0);
  const neto = montoTras(texto, /monto\s+neto\s*[:$]?\s*\$?\s*([\d.]+)/i);
  const exento = montoTras(texto, /(?:monto\s+)?exento\s*[:$]?\s*\$?\s*([\d.]+)/i);
  const ivaTxt = texto.match(/I\.?\s?V\.?\s?A\.?\s*(?:\(?\s*19\s*%\s*\)?)?\s*[:$]?\s*\$?\s*([\d.]{2,})/i)?.[1];
  const totales = [...texto.matchAll(/(?<!sub)total\s*[:$]?\s*\$?\s*([\d.]{2,})/gi)].map(m => parseMonto(m[1]));
  const total = totales.length ? Math.max(...totales) : 0;
  // Razón social: la de "Señor(es)" es el receptor; la del emisor es la primera línea con nombre del documento
  const lineas = texto.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const receptor = texto.match(/se[ñn]or(?:\(es\)|es)?\s*[:.]?\s*([^\n]{3,80})/i)?.[1].trim() ?? '';
  const nombreEmisor = lineas.find(l => /[a-záéíóúñ]{3,}/i.test(l) && !/factura|nota de|r\.?u\.?t|s\.?i\.?i|giro|fecha|direcci|n[°ºo]\s*\d/i.test(l)) ?? '';
  const campos: CamposFactura = { libro, tipoDoc, folio, fechaEmision: fechaEnTexto(texto), rutContraparte: contraparte, razonSocial: emitida ? receptor : nombreEmisor,
    exento, neto, iva: ivaTxt ? parseMonto(ivaTxt) : undefined, total: total || undefined };
  const faltan = [!tipoDoc && 'el tipo de documento', !folio && 'el folio', !campos.fechaEmision && 'la fecha', !contraparte && 'el RUT de la contraparte', !(neto + exento) && 'el neto'].filter(Boolean) as string[];
  if (!propia) return { campos: null, faltan, ajena: ruts.length > 1, empresa: '' };
  return { campos: faltan.length ? null : campos, faltan, ajena: false, empresa: esEmpresa(propia, empresas)!.rut };
}
