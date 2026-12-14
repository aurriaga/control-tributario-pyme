// Bandeja de lo subido en el día: las boletas y facturas sueltas (foto, PDF o XML) no pasan directo a los libros.
// Quedan aquí con lo que la app entendió, para que el usuario confirme la categoría, el medio de pago o el libro, o
// las descarte. Lo que se confirma pasa a "Gastos con boleta" o a "Compras y ventas"; lo repetido se avisa.
import { idBoleta, observacionesBoleta, type Boleta } from './boletas';
import type { Documento } from './rcv';
import { observacionesDocumento } from './controles';

export interface ItemBandeja {
  id: string;
  tipo: 'boleta' | 'factura';
  archivo: string;
  subido: string;           // AAAA-MM-DD en que se subió
  boleta?: Boleta;
  doc?: Documento;
  repetido: boolean;        // ya estaba en los libros (o en la bandeja) al subirlo
  sugerida?: { categoria: string; motivo: string; fuerza: 'alta' | 'media' };   // categoría que propuso Riffo Junior
}

const NOMBRE: Record<number, string> = { 33: 'Factura', 34: 'Factura exenta', 46: 'Factura de compra', 56: 'Nota de débito', 61: 'Nota de crédito' };

/** Título corto de lo que es el documento, para la bandeja. */
export function tituloItem(x: ItemBandeja): string {
  if (x.boleta) return `Boleta de gasto${x.boleta.comercio ? `: ${x.boleta.comercio}` : ''}`;
  const d = x.doc!;
  return `${NOMBRE[d.tipoDoc] ?? `Documento ${d.tipoDoc}`} ${d.libro === 'VENTA' ? 'emitida' : 'recibida'} N° ${d.folio}: ${d.razonSocial}`;
}

/** Lo que falta o no calza en un elemento de la bandeja. */
export function observacionesItem(x: ItemBandeja, hoy?: string): string[] {
  const o = x.boleta ? observacionesBoleta(x.boleta, hoy) : observacionesDocumento(x.doc!);
  return x.repetido ? ['Ya estaba cargado: si lo confirmas, no se duplica.', ...o] : o;
}

/** Pasa a la bandeja las boletas y facturas leídas de un archivo, marcando las que ya estaban. */
export function aBandeja(
  leido: { archivo: string; boletas?: Boleta[]; documentos?: Documento[] },
  ya: { claves: Set<string>; boletas: Set<string>; bandeja: ItemBandeja[] },
  hoy: string,
): ItemBandeja[] {
  const enBandeja = new Set(ya.bandeja.map(x => x.id));
  const items: ItemBandeja[] = [];
  for (const b of leido.boletas ?? []) {
    const id = `B|${b.id}`;
    items.push({ id: enBandeja.has(id) ? `${id}|${hoy}|${items.length}` : id, tipo: 'boleta', archivo: leido.archivo, subido: hoy, boleta: b, repetido: ya.boletas.has(b.id) || enBandeja.has(id) });
  }
  for (const d of leido.documentos ?? []) {
    const id = `F|${d.clave}`;
    items.push({ id: enBandeja.has(id) ? `${id}|${hoy}|${items.length}` : id, tipo: 'factura', archivo: leido.archivo, subido: hoy, doc: d, repetido: ya.claves.has(d.clave) || enBandeja.has(id) });
  }
  return items;
}

/** Cambia los datos de una boleta en la bandeja (y recalcula su identificador). */
export function editarBoleta(x: ItemBandeja, cambios: Partial<Pick<Boleta, 'fecha' | 'total' | 'comercio' | 'categoria' | 'medioPago'>>): ItemBandeja {
  if (!x.boleta) return x;
  const b = { ...x.boleta, ...cambios };
  if (cambios.total !== undefined) b.total = Math.max(0, Math.round(cambios.total));
  b.id = idBoleta(b);
  const sugerida = cambios.categoria !== undefined && cambios.categoria !== x.sugerida?.categoria ? undefined : x.sugerida;
  return { ...x, boleta: b, sugerida };
}

/** Cambia el plazo de pago de una factura en la bandeja. */
export function editarFactura(x: ItemBandeja, cambios: Partial<Pick<Documento, 'plazoDias' | 'categoria'>>): ItemBandeja {
  if (!x.doc) return x;
  const d = { ...x.doc, ...cambios };
  if (cambios.plazoDias !== undefined) d.plazoDias = Math.max(0, Math.round(cambios.plazoDias));
  return { ...x, doc: d };
}

/** Confirma elementos: devuelve las boletas y documentos nuevos (sin repetir) y lo que queda en la bandeja. */
export function confirmar(bandeja: ItemBandeja[], ids: string[], actuales: { boletas: Boleta[]; docs: Documento[] }) {
  const elegir = new Set(ids);
  const yaB = new Set(actuales.boletas.map(b => b.id)), yaD = new Set(actuales.docs.map(d => d.clave));
  const boletas: Boleta[] = [], docs: Documento[] = [];
  let omitidos = 0;
  for (const x of bandeja.filter(i => elegir.has(i.id))) {
    if (x.boleta) { if (yaB.has(x.boleta.id)) omitidos++; else { yaB.add(x.boleta.id); boletas.push(x.boleta); } }
    if (x.doc) { if (yaD.has(x.doc.clave)) omitidos++; else { yaD.add(x.doc.clave); docs.push(x.doc); } }
  }
  return { boletas, docs, omitidos, resto: bandeja.filter(i => !elegir.has(i.id)) };
}
