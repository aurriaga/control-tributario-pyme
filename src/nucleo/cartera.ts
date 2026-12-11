// Cartera por cobrar y por pagar: lo que falta cobrar a clientes y pagar a proveedores, con su vencimiento.
// Equivale a GenerarCartera/BloqueCartera del Excel: situación (vencida, por vencer, al día), días de atraso,
// tramos de antigüedad y el aviso de la Ley 21.131 (pago a 30 días).
// Ley 21.131 (D.O. 16-01-2019, modifica la Ley 19.983): el plazo general para pagar una factura es de 30 días corridos
// desde su recepción; un plazo mayor exige un acuerdo por escrito (y, sobre 60 días, inscrito en el registro del
// Ministerio de Economía). Fuente: bcn.cl/leychile, idNorma 1127890. Confianza alta en el plazo de 30 días.
import { signoDoc, type Documento } from './rcv';

export type Situacion = 'Vencida' | 'Por vencer' | 'Al día' | 'Nota de crédito';
export type Tramo = 'Al día' | '1 a 30 días' | '31 a 60 días' | '61 a 90 días' | 'Más de 90 días';
export const TRAMOS: Tramo[] = ['Al día', '1 a 30 días', '31 a 60 días', '61 a 90 días', 'Más de 90 días'];
export const PLAZO_LEY_21131 = 30;

export interface FilaCartera {
  clave: string; libro: 'VENTA' | 'COMPRA'; situacion: Situacion; diasAtraso: number; vence: string; contraparte: string; rut: string;
  tipoDoc: number; folio: number; emision: string; plazo: number; saldo: number; tramo: Tramo; alerta: string;
}
export interface LadoCartera { filas: FilaCartera[]; total: number; vencido: number; porTramo: Record<Tramo, number> }
export interface Cartera { hoy: string; cobrar: LadoCartera; pagar: LadoCartera }

const dia = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86400000;
const masDias = (iso: string, n: number) => new Date((dia(iso) + n) * 86400000).toISOString().slice(0, 10);
const tramoDe = (d: number): Tramo => (d <= 0 ? 'Al día' : d <= 30 ? '1 a 30 días' : d <= 60 ? '31 a 60 días' : d <= 90 ? '61 a 90 días' : 'Más de 90 días');

/** Arma la cartola de lo pendiente a la fecha "hoy" (AAAA-MM-DD). */
export function cartera(docs: Documento[], hoy: string, o: { empresa?: string; diasPorVencer?: number } = {}): Cartera {
  const porVencer = o.diasPorVencer ?? 7;
  const lado = (libro: 'VENTA' | 'COMPRA'): LadoCartera => {
    const filas: FilaCartera[] = [];
    for (const d of docs) {
      if (d.libro !== libro || d.estado !== (libro === 'VENTA' ? 'POR COBRAR' : 'POR PAGAR')) continue;
      if (o.empresa && d.empresa !== o.empresa) continue;
      if (d.origen.startsWith('RCV resumen') || !d.fechaEmision) continue;           // el resumen del RCV no trae facturas una a una
      if (libro === 'COMPRA' && (d.tipoDoc === 40 || d.tipoDoc === 43)) continue;     // la liquidación-factura se salda con la venta, no se paga
      const s = signoDoc(d.tipoDoc), plazo = Number.isFinite(d.plazoDias) ? d.plazoDias : 0;
      const vence = masDias(d.fechaEmision, plazo);
      const atraso = s < 0 ? 0 : Math.max(0, dia(hoy) - dia(vence));
      const situacion: Situacion = s < 0 ? 'Nota de crédito' : atraso > 0 ? 'Vencida' : dia(vence) - dia(hoy) <= porVencer ? 'Por vencer' : 'Al día';
      // Aviso de la Ley 21.131: plazo pactado sobre 30 días, o factura impaga pasados los 30 días desde su recepción
      const base = d.fechaRecepcion && /^\d{4}-\d{2}-\d{2}/.test(d.fechaRecepcion) ? d.fechaRecepcion.slice(0, 10) : d.fechaEmision;
      const desdeRecepcion = dia(hoy) - dia(base);
      const alerta = s < 0 ? ''
        : plazo > PLAZO_LEY_21131 ? `Plazo de ${plazo} días: sobre 30 días la Ley 21.131 exige acuerdo por escrito.`
        : desdeRecepcion > PLAZO_LEY_21131 ? (libro === 'COMPRA' ? `Impaga hace ${desdeRecepcion} días: pasó el plazo de 30 días de la Ley 21.131.` : `El cliente lleva ${desdeRecepcion} días sin pagar: pasó el plazo de 30 días de la Ley 21.131.`)
        : '';
      filas.push({ clave: d.clave, libro, situacion, diasAtraso: atraso, vence, contraparte: d.razonSocial, rut: d.rutContraparte, tipoDoc: d.tipoDoc, folio: d.folio,
        emision: d.fechaEmision, plazo, saldo: s * d.total, tramo: tramoDe(atraso), alerta });
    }
    filas.sort((a, b) => b.diasAtraso - a.diasAtraso || a.vence.localeCompare(b.vence));
    const porTramo = Object.fromEntries(TRAMOS.map(t => [t, 0])) as Record<Tramo, number>;
    for (const f of filas) porTramo[f.tramo] += f.saldo;
    return { filas, total: filas.reduce((s, f) => s + f.saldo, 0), vencido: filas.filter(f => f.diasAtraso > 0).reduce((s, f) => s + f.saldo, 0), porTramo };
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
  const cab = ['Situación', 'Días atraso', 'Vence', 'Contraparte', 'RUT', 'Tipo', 'Folio', 'Emisión', 'Plazo', 'Saldo', 'Tramo', 'Alerta Ley 21.131'];
  const bloque = (titulo: string, l: LadoCartera) => [[titulo], cab, ...l.filas.map(f => [f.situacion, f.diasAtraso, f.vence, f.contraparte, f.rut, f.tipoDoc, f.folio, f.emision, f.plazo, f.saldo, f.tramo, f.alerta]),
    ['', '', '', `TOTAL PENDIENTE (vencido ${l.vencido})`, '', '', '', '', '', l.total], []];
  return '﻿' + [[`Cartera al ${c.hoy}`], [], ...bloque('POR COBRAR', c.cobrar), ...bloque('POR PAGAR', c.pagar)].map(l => l.map(q).join(';')).join('\r\n');
}
