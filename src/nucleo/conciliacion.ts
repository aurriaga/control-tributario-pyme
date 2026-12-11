// Conciliación bancaria formal: el libro (lo registrado como cobrado o pagado) contra la cartola del banco.
// Equivale a ConciliarInterno/ReconstruirLibro de modConciliacion.bas del Excel:
//   - el libro se arma con las facturas cobradas o pagadas (por su fecha de pago), los pagos del F29, los gastos con
//     boleta pagados con débito o transferencia y las partidas que el usuario agrega a mano;
//   - cada movimiento del banco busca su partida: primero por el vínculo con la factura, después por monto con una
//     tolerancia de días;
//   - lo que queda del banco es CARGO/ABONO NO REGISTRADO (o CLASIFICADO, si una regla ya dijo qué es) y lo que queda
//     del libro es EN TRÁNSITO. Un movimiento igual a otro (fecha, monto, glosa y documento) es POSIBLE DUPLICADO.
import { signoDoc, type Documento } from './rcv';
import type { Movimiento } from './cartola';
import { f29PorPeriodo, type F29 } from './f29';
import { refBoleta, type Boleta } from './boletas';

export type OrigenPartida = 'Factura' | 'F29' | 'Boleta' | 'Manual';
export interface PartidaLibro { id: string; fecha: string; glosa: string; monto: number; origen: OrigenPartida }   // monto > 0 entra al banco
export interface PartidaManual { id: string; fecha: string; glosa: string; monto: number }
export interface ConfigConciliacion { tolerancia: number; manuales: PartidaManual[] }
export const configConciliacion = (): ConfigConciliacion => ({ tolerancia: 3, manuales: [] });

export type EstadoConc = 'Conciliado' | 'Clasificado' | 'En tránsito' | 'Cargo no registrado' | 'Abono no registrado' | 'Posible duplicado';
export interface FilaConc {
  estado: EstadoConc;
  fecha: string;            // del banco o, si es en tránsito, del libro
  glosa: string;
  monto: number;            // > 0 entra, < 0 sale
  mov?: string;             // clave del movimiento del banco
  partida?: string;         // id de la partida del libro
  origen?: OrigenPartida;
  fechaLibro?: string;
  dias?: number;            // diferencia de días entre el banco y el libro
  asociable?: boolean;      // calce por monto con una boleta: se puede dejar asociado al banco
}
export interface ResumenConc {
  saldoCartola: number | null;      // último saldo de la cartola al cierre (suma de las cuentas incluidas)
  transitoEntra: number; transitoSale: number;
  saldoConciliado: number | null;   // saldo cartola + depósitos en tránsito − pagos en tránsito
  noRegistradoCargos: number; noRegistradoAbonos: number; duplicados: number; clasificado: number;
  conteo: Record<EstadoConc, number>;
}
export interface Conciliacion { desde: string; hasta: string; cuenta: string; tolerancia: number; filas: FilaConc[]; resumen: ResumenConc }

const MARCA_CONSOLIDADO = 'COBRO CONSOLIDADO';    // la misma marca que usa la contabilidad (contabilidad.ts)
const dia = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86400000;
const sumaDias = (iso: string, n: number) => new Date((dia(iso) + n) * 86400000).toISOString().slice(0, 10);
const fechaISO = (ddmmaaaa: string) => { const m = ddmmaaaa.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const NOMBRE_DOC: Record<number, string> = { 33: 'Factura', 34: 'Factura exenta', 46: 'Factura de compra', 56: 'Nota de débito', 61: 'Nota de crédito', 39: 'Boleta', 41: 'Boleta exenta' };

/** Partidas del libro de banco: lo que la empresa registró como cobrado o pagado. */
export function partidasLibro(docs: Documento[], f29s: F29[], boletas: Boleta[] = [], manuales: PartidaManual[] = []): PartidaLibro[] {
  const p: PartidaLibro[] = [];
  for (const d of docs) {
    if (!d.fechaPago || !(d.estado === 'COBRADA' || d.estado === 'PAGADA')) continue;
    if (d.observacion.toUpperCase().includes(MARCA_CONSOLIDADO)) continue;      // se salda en bloque, sin calce uno a uno
    const s = signoDoc(d.tipoDoc) * (d.libro === 'VENTA' ? 1 : -1);
    p.push({ id: d.clave, fecha: d.fechaPago, origen: 'Factura', monto: s * d.total,
      glosa: `${d.libro === 'VENTA' ? 'Cobro' : 'Pago'} ${NOMBRE_DOC[d.tipoDoc] ?? `documento ${d.tipoDoc}`} N° ${d.folio} - ${d.razonSocial}` });
  }
  for (const f of f29PorPeriodo(f29s).values()) {
    // Código 91: total a pagar dentro del plazo. Si se pagó atrasado, el banco descuenta el código 94 (total a pagar
    // con recargo: 91 más reajuste, intereses y multas). Confianza media en el código 94.
    const recargo = f.codigos['94'] ?? 0, total = recargo > 0 ? recargo : f.codigos['91'] ?? 0, fecha = fechaISO(f.fechaPresentacion);
    if (total > 0 && fecha) p.push({ id: `F29|${f.periodo}`, fecha, origen: 'F29', monto: -total,
      glosa: `Pago F29 ${f.periodo} (folio ${f.folio})${recargo > 0 ? ', con recargo' : ''}` });
  }
  // Las boletas pagadas con tarjeta de crédito no pasan por la cuenta corriente: salen en el estado de la tarjeta
  for (const b of boletas) if (b.estado === 'VIGENTE' && b.medioPago !== 'Efectivo' && b.medioPago !== 'Crédito' && b.total > 0 && b.fecha)
    p.push({ id: refBoleta(b), fecha: b.fecha, origen: 'Boleta', monto: -b.total, glosa: `Gasto con boleta: ${b.comercio || 'comercio'}${b.numero ? ` N° ${b.numero}` : ''} (${b.medioPago.toLowerCase()})` });
  for (const m of manuales) if (m.monto && m.fecha) p.push({ id: `MAN|${m.id}`, fecha: m.fecha, origen: 'Manual', monto: m.monto, glosa: m.glosa || 'Partida manual' });
  return p;
}

const firma = (m: Movimiento) => [m.cuenta, m.fecha, m.cargo, m.abono, m.descripcion.trim().toLowerCase().replace(/\s+/g, ' '), m.documento.trim()].join('|');

/** Concilia un período (AAAA-MM-DD a AAAA-MM-DD) de una cuenta ('' = todas). */
export function conciliar(movs: Movimiento[], partidas: PartidaLibro[], o: { desde: string; hasta: string; cuenta?: string; tolerancia?: number }): Conciliacion {
  const tol = Math.max(0, Math.round(o.tolerancia ?? 3)), cuenta = o.cuenta ?? '';
  const deCuenta = movs.filter(m => !cuenta || m.cuenta === cuenta);
  const periodo = deCuenta.filter(m => m.fecha >= o.desde && m.fecha <= o.hasta).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.clave.localeCompare(b.clave));
  const filas: FilaConc[] = [];
  const usadas = new Set<string>();
  const porId = new Map(partidas.map(p => [p.id, p]));
  const monto = (m: Movimiento) => m.abono - m.cargo;

  // 1. Posibles duplicados: el segundo movimiento idéntico no se concilia
  const vistos = new Set<string>(), pendientes: Movimiento[] = [];
  for (const m of periodo) {
    const f = firma(m);
    if (vistos.has(f)) filas.push({ estado: 'Posible duplicado', fecha: m.fecha, glosa: m.descripcion, monto: monto(m), mov: m.clave });
    else { vistos.add(f); pendientes.push(m); }
  }
  // 2. Vínculo con la factura (o la boleta) que se aceptó en "Cobros y pagos"
  const sinVinculo: Movimiento[] = [];
  for (const m of pendientes) {
    const ps = (m.docs ?? []).map(k => porId.get(k)).filter((p): p is PartidaLibro => !!p && !usadas.has(p.id));
    if (!ps.length) { sinVinculo.push(m); continue; }
    ps.forEach(p => usadas.add(p.id));
    filas.push({ estado: 'Conciliado', fecha: m.fecha, glosa: m.descripcion, monto: monto(m), mov: m.clave, partida: ps.map(p => p.id).join(' + '),
      origen: ps[0].origen, fechaLibro: ps[0].fecha, dias: Math.abs(dia(m.fecha) - dia(ps[0].fecha)) });
  }
  // 3. Calce por monto dentro de la tolerancia de días (la partida más cercana en fecha)
  const candidatas = partidas.filter(p => p.fecha >= sumaDias(o.desde, -tol) && p.fecha <= sumaDias(o.hasta, tol));
  const resto: Movimiento[] = [];
  for (const m of sinVinculo) {
    const v = monto(m);
    let mejor: PartidaLibro | null = null, dMejor = Infinity;
    for (const p of candidatas) {
      if (usadas.has(p.id) || Math.abs(p.monto - v) >= 0.5) continue;
      const d = Math.abs(dia(m.fecha) - dia(p.fecha));
      if (d <= tol && d < dMejor) { mejor = p; dMejor = d; }
    }
    if (!mejor) { resto.push(m); continue; }
    usadas.add(mejor.id);
    filas.push({ estado: 'Conciliado', fecha: m.fecha, glosa: m.descripcion, monto: v, mov: m.clave, partida: mejor.id, origen: mejor.origen, fechaLibro: mejor.fecha,
      dias: dMejor, asociable: m.estado === 'pendiente' && mejor.origen === 'Boleta' });
  }
  // 4. Lo que queda del banco
  for (const m of resto) {
    const v = monto(m);
    if (m.estado === 'conciliado') filas.push({ estado: 'Conciliado', fecha: m.fecha, glosa: m.descripcion, monto: v, mov: m.clave });
    else if (m.estado === 'clasificado') filas.push({ estado: 'Clasificado', fecha: m.fecha, glosa: `${m.descripcion}${m.categoria ? ` [${m.categoria}]` : ''}`, monto: v, mov: m.clave });
    else filas.push({ estado: v < 0 ? 'Cargo no registrado' : 'Abono no registrado', fecha: m.fecha, glosa: m.descripcion, monto: v, mov: m.clave });
  }
  // 5. Lo que queda del libro dentro del período: en tránsito (registrado, todavía no pasa por el banco)
  for (const p of partidas) if (!usadas.has(p.id) && p.fecha >= o.desde && p.fecha <= o.hasta)
    filas.push({ estado: 'En tránsito', fecha: p.fecha, glosa: p.glosa, monto: p.monto, partida: p.id, origen: p.origen, fechaLibro: p.fecha });

  filas.sort((a, b) => a.fecha.localeCompare(b.fecha));
  // Resumen: saldo de la cartola al cierre y saldo conciliado
  const ult = new Map<string, { fecha: string; saldo: number }>();
  for (const m of deCuenta) if (m.saldo !== null && m.fecha <= o.hasta) {
    const u = ult.get(m.cuenta);
    if (!u || m.fecha >= u.fecha) ult.set(m.cuenta, { fecha: m.fecha, saldo: m.saldo });
  }
  const saldoCartola = ult.size ? [...ult.values()].reduce((s, u) => s + u.saldo, 0) : null;
  const sum = (e: EstadoConc, f: (x: number) => boolean = () => true) => filas.filter(x => x.estado === e && f(x.monto)).reduce((s, x) => s + x.monto, 0);
  const transitoEntra = sum('En tránsito', x => x > 0), transitoSale = -sum('En tránsito', x => x < 0);
  const conteo = Object.fromEntries((['Conciliado', 'Clasificado', 'En tránsito', 'Cargo no registrado', 'Abono no registrado', 'Posible duplicado'] as EstadoConc[])
    .map(e => [e, filas.filter(x => x.estado === e).length])) as Record<EstadoConc, number>;
  return {
    desde: o.desde, hasta: o.hasta, cuenta, tolerancia: tol, filas,
    resumen: {
      saldoCartola, transitoEntra, transitoSale, saldoConciliado: saldoCartola === null ? null : saldoCartola + transitoEntra - transitoSale,
      noRegistradoCargos: -sum('Cargo no registrado'), noRegistradoAbonos: sum('Abono no registrado'), duplicados: sum('Posible duplicado'), clasificado: sum('Clasificado'), conteo,
    },
  };
}

/** Deja asociados al banco los gastos con boleta que calzaron por monto: el cargo queda conciliado con la boleta. */
export function asociarBoletas(c: Conciliacion, movs: Movimiento[], boletas: Boleta[]): { movs: Movimiento[]; boletas: Boleta[]; n: number } {
  const pares = new Map(c.filas.filter(f => f.asociable && f.mov && f.partida).map(f => [f.mov!, f.partida!]));
  if (!pares.size) return { movs, boletas, n: 0 };
  const movDe = new Map([...pares].map(([m, p]) => [p, m]));
  return {
    movs: movs.map(m => (pares.has(m.clave) ? { ...m, estado: 'conciliado' as const, docs: [pares.get(m.clave)!] } : m)),
    boletas: boletas.map(b => (movDe.has(refBoleta(b)) ? { ...b, movimiento: movDe.get(refBoleta(b)) } : b)),
    n: pares.size,
  };
}

/** Informe de la conciliación en CSV (separado por punto y coma, se abre en Excel). */
export function conciliacionCSV(c: Conciliacion, empresa: string): string {
  const q = (v: unknown) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const r = c.resumen;
  const filas: unknown[][] = [
    ['Conciliación bancaria', empresa], ['Período', `${c.desde} a ${c.hasta}`], ['Cuenta', c.cuenta || 'Todas'], ['Tolerancia (días)', c.tolerancia], [],
    ['Saldo según cartola al cierre', r.saldoCartola ?? 'sin saldo en la cartola'],
    ['Más depósitos en tránsito', r.transitoEntra], ['Menos pagos en tránsito', r.transitoSale],
    ['Saldo conciliado', r.saldoConciliado ?? ''], [],
    ['Cargos no registrados en el libro', r.noRegistradoCargos], ['Abonos no registrados en el libro', r.noRegistradoAbonos],
    ['Posibles duplicados', r.duplicados], [],
    ['Estado', 'Fecha banco', 'Fecha libro', 'Glosa', 'Monto', 'Origen', 'Días de diferencia'],
    ...c.filas.map(f => [f.estado, f.mov ? f.fecha : '', f.fechaLibro ?? '', f.glosa, f.monto, f.origen ?? '', f.dias ?? '']),
  ];
  return '﻿' + filas.map(l => l.map(q).join(';')).join('\r\n');
}

/** Períodos (AAAA-MM) con movimientos del banco, del más reciente al más antiguo. */
export const mesesBanco = (movs: Movimiento[]) => [...new Set(movs.map(m => m.fecha.slice(0, 7)).filter(Boolean))].sort().reverse();
export const finDeMes = (p: string) => { const [y, m] = p.split('-').map(Number); return `${p}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`; };
