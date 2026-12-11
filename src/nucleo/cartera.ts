// Cartera por cobrar y por pagar: lo que falta cobrar a clientes y pagar a proveedores, con su vencimiento.
// Equivale a GenerarCartera/BloqueCartera del Excel: situación (vencida, por vencer, al día), días de atraso,
// tramos de antigüedad y el aviso de la Ley 21.131 (pago a 30 días).
// Ley 21.131 (D.O. 16-01-2019, modifica la Ley 19.983): el plazo general para pagar una factura es de 30 días corridos
// desde su recepción. Un plazo mayor solo vale si se pacta por escrito, no es abusivo y se inscribe en el registro del
// Ministerio de Economía dentro de 5 días hábiles; si no, rige el de 30 días. La mora da derecho a una comisión fija
// de cobranza del 1% del saldo insoluto y al interés corriente para operaciones no reajustables en moneda nacional de
// más de 90 días. Fuentes: bcn.cl/leychile idNorma 1127890 y el texto de la ley publicado por el Ministerio de Economía.
// Confianza alta en el plazo y el registro; media en el cálculo del interés (la tasa la publica la CMF y aquí se
// cuenta en días corridos sobre base 360).
import { signoDoc, type Documento } from './rcv';

export type Situacion = 'Vencida' | 'Por vencer' | 'Al día' | 'Nota de crédito';
export type Tramo = 'Al día' | '1 a 30 días' | '31 a 60 días' | '61 a 90 días' | 'Más de 90 días';
export const TRAMOS: Tramo[] = ['Al día', '1 a 30 días', '31 a 60 días', '61 a 90 días', 'Más de 90 días'];
export const PLAZO_LEY_21131 = 30;
export const COMISION_COBRANZA = 0.01;    // 1% del saldo insoluto (Ley 21.131)

export interface FilaCartera {
  clave: string; libro: 'VENTA' | 'COMPRA'; situacion: Situacion; diasAtraso: number; vence: string; contraparte: string; rut: string;
  tipoDoc: number; folio: number; emision: string; recepcion: string; plazo: number; saldo: number; tramo: Tramo; alerta: string;
  comision: number;          // comisión de cobranza del 1% si está en mora
  interes: number | null;    // interés por mora con la tasa indicada; null si no se indicó tasa
}
export interface LadoCartera { filas: FilaCartera[]; total: number; vencido: number; porTramo: Record<Tramo, number>; comision: number; interes: number | null }
export interface Cartera { hoy: string; cobrar: LadoCartera; pagar: LadoCartera }

const dia = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86400000;
const masDias = (iso: string, n: number) => new Date((dia(iso) + n) * 86400000).toISOString().slice(0, 10);
const tramoDe = (d: number): Tramo => (d <= 0 ? 'Al día' : d <= 30 ? '1 a 30 días' : d <= 60 ? '31 a 60 días' : d <= 90 ? '61 a 90 días' : 'Más de 90 días');

/** Arma la cartola de lo pendiente a la fecha "hoy" (AAAA-MM-DD). */
export function cartera(docs: Documento[], hoy: string, o: { empresa?: string; diasPorVencer?: number; tasaAnual?: number } = {}): Cartera {
  const porVencer = o.diasPorVencer ?? 7;
  const tasa = o.tasaAnual !== undefined && Number.isFinite(o.tasaAnual) && o.tasaAnual > 0 ? o.tasaAnual : null;   // % anual
  const lado = (libro: 'VENTA' | 'COMPRA'): LadoCartera => {
    const filas: FilaCartera[] = [];
    for (const d of docs) {
      if (d.libro !== libro || d.estado !== (libro === 'VENTA' ? 'POR COBRAR' : 'POR PAGAR')) continue;
      if (o.empresa && d.empresa !== o.empresa) continue;
      if (d.origen.startsWith('RCV resumen') || !d.fechaEmision) continue;           // el resumen del RCV no trae facturas una a una
      if (libro === 'COMPRA' && (d.tipoDoc === 40 || d.tipoDoc === 43)) continue;     // la liquidación-factura se salda con la venta, no se paga
      const s = signoDoc(d.tipoDoc), plazo = Number.isFinite(d.plazoDias) ? d.plazoDias : 0;
      // El plazo se cuenta desde la recepción de la factura (Ley 21.131); si no se conoce, desde la emisión
      const recepcion = d.fechaRecepcion && /^\d{4}-\d{2}-\d{2}/.test(d.fechaRecepcion) ? d.fechaRecepcion.slice(0, 10) : '';
      const base = recepcion || d.fechaEmision;
      const vence = masDias(base, plazo);
      const atraso = s < 0 ? 0 : Math.max(0, dia(hoy) - dia(vence));
      const situacion: Situacion = s < 0 ? 'Nota de crédito' : atraso > 0 ? 'Vencida' : dia(vence) - dia(hoy) <= porVencer ? 'Por vencer' : 'Al día';
      // Aviso de la Ley 21.131: plazo pactado sobre 30 días, o factura impaga pasados los 30 días desde su recepción
      const desdeRecepcion = dia(hoy) - dia(base);
      const alerta = s < 0 ? ''
        : plazo > PLAZO_LEY_21131 ? `Plazo de ${plazo} días: sobre 30 días la Ley 21.131 exige un acuerdo por escrito, no abusivo e inscrito en el registro del Ministerio de Economía dentro de 5 días hábiles. Si no, rige el plazo de 30 días.`
        : desdeRecepcion > PLAZO_LEY_21131 ? (libro === 'COMPRA' ? `Impaga hace ${desdeRecepcion} días: pasó el plazo de 30 días de la Ley 21.131.` : `El cliente lleva ${desdeRecepcion} días sin pagar: pasó el plazo de 30 días de la Ley 21.131.`)
        : '';
      // Mora (Ley 21.131): comisión fija del 1% del saldo insoluto e interés corriente por los días de atraso
      const saldo = s * d.total, enMora = s > 0 && atraso > 0;
      const comision = enMora ? Math.round(saldo * COMISION_COBRANZA) : 0;
      const interes = tasa === null ? null : enMora ? Math.round(saldo * (tasa / 100) * atraso / 360) : 0;
      filas.push({ clave: d.clave, libro, situacion, diasAtraso: atraso, vence, contraparte: d.razonSocial, rut: d.rutContraparte, tipoDoc: d.tipoDoc, folio: d.folio,
        emision: d.fechaEmision, recepcion, plazo, saldo, tramo: tramoDe(atraso), alerta, comision, interes });
    }
    filas.sort((a, b) => b.diasAtraso - a.diasAtraso || a.vence.localeCompare(b.vence));
    const porTramo = Object.fromEntries(TRAMOS.map(t => [t, 0])) as Record<Tramo, number>;
    for (const f of filas) porTramo[f.tramo] += f.saldo;
    return { filas, total: filas.reduce((s, f) => s + f.saldo, 0), vencido: filas.filter(f => f.diasAtraso > 0).reduce((s, f) => s + f.saldo, 0), porTramo,
      comision: filas.reduce((s, f) => s + f.comision, 0), interes: tasa === null ? null : filas.reduce((s, f) => s + (f.interes ?? 0), 0) };
  };
  return { hoy, cobrar: lado('VENTA'), pagar: lado('COMPRA') };
}

/** Agrupa una lista de la cartera por cliente o proveedor (para ver a quién cobrar primero). */
export function porContraparte(filas: FilaCartera[]) {
  const m = new Map<string, { rut: string; nombre: string; n: number; saldo: number; vencido: number; maxAtraso: number }>();
  for (const f of filas) {
    const x = m.get(f.rut) ?? { rut: f.rut, nombre: f.contraparte, n: 0, saldo: 0, vencido: 0, maxAtraso: 0 };
    x.n++; x.saldo += f.saldo; if (f.diasAtraso > 0) x.vencido += f.saldo; x.maxAtraso = Math.max(x.maxAtraso, f.diasAtraso); m.set(f.rut, x);
  }
  return [...m.values()].sort((a, b) => b.vencido - a.vencido || b.saldo - a.saldo);
}

/** Cambia el plazo de pago de un documento (por ejemplo, el pactado con el cliente). */
export const cambiarPlazo = (d: Documento, dias: number): Documento => ({ ...d, plazoDias: Math.max(0, Math.round(dias)) });

/** Cartera en CSV (separado por punto y coma). */
export function carteraCSV(c: Cartera): string {
  const q = (v: unknown) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const cab = ['Situación', 'Días atraso', 'Vence', 'Contraparte', 'RUT', 'Tipo', 'Folio', 'Emisión', 'Recepción', 'Plazo', 'Saldo', 'Tramo', 'Comisión 1% (Ley 21.131)', 'Interés por mora', 'Alerta Ley 21.131'];
  const bloque = (titulo: string, l: LadoCartera) => [[titulo], cab, ...l.filas.map(f => [f.situacion, f.diasAtraso, f.vence, f.contraparte, f.rut, f.tipoDoc, f.folio, f.emision, f.recepcion, f.plazo, f.saldo, f.tramo, f.comision, f.interes ?? '', f.alerta]),
    ['', '', '', `TOTAL PENDIENTE (vencido ${l.vencido})`, '', '', '', '', '', l.total], []];
  return '﻿' + [[`Cartera al ${c.hoy}`], [], ...bloque('POR COBRAR', c.cobrar), ...bloque('POR PAGAR', c.pagar)].map(l => l.map(q).join(';')).join('\r\n');
}
