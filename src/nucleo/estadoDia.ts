// Estado del día: lo que muestra Inicio para saber cómo está la empresa hoy. Junta el saldo del banco según la última
// cartola, la conciliación de los últimos días, lo que vence hoy o está atrasado, el IVA del mes hasta hoy, las
// boletas sin categoría y lo que espera en la bandeja de lo subido.
import { signoDoc, type Documento } from './rcv';
import type { Movimiento } from './cartola';
import type { F29 } from './f29';
import type { Boleta } from './boletas';
import { cartera } from './cartera';
import { conciliar, partidasLibro, type PartidaManual } from './conciliacion';
import { periodoDe } from './resumen';
import { ultimaFecha as ultimaFechaCargada } from './observado';

export const ANOTADO = 'Anotado a mano';
export const esAnotado = (m: Movimiento) => m.archivo === ANOTADO;

export type Rango = 'hoy' | 'ayer' | '7dias' | 'mes';
export const RANGOS: { id: Rango; texto: string }[] = [
  { id: 'hoy', texto: 'Hoy' }, { id: 'ayer', texto: 'Ayer' }, { id: '7dias', texto: 'Últimos 7 días' }, { id: 'mes', texto: 'Un mes' },
];

const dia = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86400000;
export const sumarDias = (iso: string, n: number) => new Date((dia(iso) + n) * 86400000).toISOString().slice(0, 10);
const finMes = (mes: string) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).toISOString().slice(0, 10);

/** Fechas desde y hasta de un rango (para "mes", el mes elegido AAAA-MM). */
export function fechasRango(r: Rango, hoy: string, mes?: string): { desde: string; hasta: string } {
  if (r === 'hoy') return { desde: hoy, hasta: hoy };
  if (r === 'ayer') { const a = sumarDias(hoy, -1); return { desde: a, hasta: a }; }
  if (r === '7dias') return { desde: sumarDias(hoy, -6), hasta: hoy };
  const m = mes || hoy.slice(0, 7);
  return { desde: `${m}-01`, hasta: finMes(m) };
}

/** Un movimiento del banco anotado a mano (cuando todavía no se descarga la cartola del día). monto > 0 entra. */
export function movimientoManual(x: { fecha: string; descripcion: string; monto: number; cuenta?: string }, n = Date.now()): Movimiento {
  const monto = Math.round(x.monto);
  return { clave: `MAN|${x.fecha}|${monto}|${n}`, cuenta: x.cuenta || ANOTADO, banco: ANOTADO, fecha: x.fecha, descripcion: x.descripcion.trim() || 'Movimiento anotado a mano',
    documento: '', cargo: Math.max(0, -monto), abono: Math.max(0, monto), saldo: null, archivo: ANOTADO, estado: 'pendiente' };
}

export interface EstadoDia {
  hoy: string;
  banco: { saldo: number; fecha: string } | null;           // saldo de la última cartola (suma de las cuentas)
  diasSinCartola: number | null;                             // días desde el último movimiento cargado
  semana: { conciliados: number; porRevisar: number; enTransito: number };   // últimos 7 días
  cobrar: { venceHoy: number; atrasado: number; nAtrasadas: number };
  pagar: { venceHoy: number; atrasado: number; nAtrasadas: number };
  iva: { mes: string; debito: number; credito: number; neto: number };      // neto > 0: IVA a pagar
  boletasSinCategoria: number;
  bandeja: number;
  ultimoDato: string | null;                                 // fecha más reciente entre documentos, banco y boletas (hasta hoy)
}

export function estadoDia(e: { empresa: string; docs: Documento[]; f29s: F29[]; movs: Movimiento[]; boletas: Boleta[]; manuales?: PartidaManual[]; bandeja?: number; tolerancia?: number }, hoy: string): EstadoDia {
  // Banco: el último saldo de cada cuenta hasta hoy (los anotados a mano no traen saldo)
  const ult = new Map<string, { fecha: string; saldo: number }>();
  let ultimaFecha = '';
  for (const m of e.movs) {
    if (m.fecha > hoy) continue;
    if (!esAnotado(m) && m.fecha > ultimaFecha) ultimaFecha = m.fecha;
    if (m.saldo === null) continue;
    const u = ult.get(m.cuenta);
    if (!u || m.fecha >= u.fecha) ult.set(m.cuenta, { fecha: m.fecha, saldo: m.saldo });
  }
  const banco = ult.size ? { saldo: [...ult.values()].reduce((s, u) => s + u.saldo, 0), fecha: [...ult.values()].reduce((f, u) => (u.fecha > f ? u.fecha : f), '') } : null;
  // Conciliación de los últimos 7 días
  const { desde, hasta } = fechasRango('7dias', hoy);
  const c = conciliar(e.movs, partidasLibro(e.docs, e.f29s, e.boletas, e.manuales ?? []), { desde, hasta, tolerancia: e.tolerancia });
  const k = c.resumen.conteo;
  // Lo que vence hoy o está atrasado
  const car = cartera(e.docs, hoy, { empresa: e.empresa });
  const lado = (filas: typeof car.cobrar.filas) => ({
    venceHoy: filas.filter(f => f.saldo > 0 && f.vence === hoy).reduce((s, f) => s + f.saldo, 0),
    atrasado: filas.filter(f => f.diasAtraso > 0).reduce((s, f) => s + f.saldo, 0),
    nAtrasadas: filas.filter(f => f.diasAtraso > 0).length,
  });
  // IVA del mes hasta hoy: débito de las ventas menos crédito de las compras cargadas
  const mes = hoy.slice(0, 7);
  let debito = 0, credito = 0;
  for (const d of e.docs) {
    if (d.estado === 'ANULADA' || d.empresa !== e.empresa || periodoDe(d) !== mes || (d.fechaEmision && d.fechaEmision > hoy)) continue;
    if (d.libro === 'VENTA') debito += signoDoc(d.tipoDoc) * d.iva; else credito += signoDoc(d.tipoDoc) * d.iva;
  }
  return {
    hoy, banco, diasSinCartola: ultimaFecha ? dia(hoy) - dia(ultimaFecha) : null,
    semana: { conciliados: k.Conciliado + k.Clasificado, porRevisar: k['Cargo no registrado'] + k['Abono no registrado'] + k['Posible duplicado'], enTransito: k['En tránsito'] },
    cobrar: lado(car.cobrar.filas), pagar: lado(car.pagar.filas),
    iva: { mes, debito, credito, neto: debito - credito },
    boletasSinCategoria: e.boletas.filter(b => b.estado === 'VIGENTE' && (!b.categoria || b.categoria === 'Por revisar')).length,
    bandeja: e.bandeja ?? 0,
    ultimoDato: ultimaFechaCargada([...e.docs.filter(d => d.empresa === e.empresa).map(d => d.fechaEmision), ...e.movs.map(m => m.fecha), ...e.boletas.map(b => b.fecha)], hoy),
  };
}


/** Al cargar la cartola, los movimientos anotados a mano que calzan (misma fecha y monto) se reemplazan por los de la
 * cartola, que pasan a llevar lo que ya se había clasificado o asociado en el anotado. */
export function reemplazarAnotados(actuales: Movimiento[], nuevos: Movimiento[]): { actuales: Movimiento[]; nuevos: Movimiento[]; reemplazados: number } {
  const anotados = actuales.filter(esAnotado);
  if (!anotados.length) return { actuales, nuevos, reemplazados: 0 };
  const usados = new Set<string>();
  const nuevos2 = nuevos.map(n => {
    const a = anotados.find(x => !usados.has(x.clave) && x.fecha === n.fecha && x.abono - x.cargo === n.abono - n.cargo);
    if (!a) return n;
    usados.add(a.clave);
    return n.estado === 'pendiente' && a.estado !== 'pendiente' ? { ...n, estado: a.estado, categoria: a.categoria, regla: a.regla, docs: a.docs } : n;
  });
  return { actuales: actuales.filter(m => !usados.has(m.clave)), nuevos: nuevos2, reemplazados: usados.size };
}
