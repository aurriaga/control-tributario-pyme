// Riffo Junior sugiere la categoría de gasto de una boleta leída de una foto. Mira, en este orden:
//   1. lo que el usuario ya decidió para el mismo RUT del comercio,
//   2. lo que decidió para un comercio con el mismo nombre,
//   3. palabras del nombre del comercio (Copec, Sodimac…) o su parecido con comercios ya clasificados,
//   4. palabras de los productos de la boleta (bencina, peaje, resma…).
// Es una propuesta: la boleta queda en "Revisar lo subido" y el usuario la confirma. Todo ocurre en el navegador.
import type { Boleta } from './boletas';
import type { ItemBandeja } from './bandeja';
import { limpiarRUT } from './rut';
import { sugerirCategoria, texto, type Propuesta } from './sugerir';
import { CATEGORIAS_GASTO } from './contabilidad';

const PLAN = CATEGORIAS_GASTO.map(c => c.categoria).filter(c => c !== 'Por revisar' && c !== 'Activo fijo');
const decidida = (b: Boleta) => !!b.categoria && b.categoria !== 'Por revisar' && b.estado !== 'ANULADA';

// Productos de la boleta → categoría (fuerza media: un producto suelto puede engañar)
const PRODUCTO: [string, RegExp][] = [
  ['Combustibles y lubricantes', /\b(bencina|gasolina|diesel|petroleo|kerosene|parafina|lubricante|aceite motor|octanos?)\b/],
  ['Peajes y autopistas', /\b(peaje|tag|pase diario|autopista)\b/],
  ['Viajes y movilización', /\b(estacionamiento|parking|pasaje|boleto|metro|bip|uber|cabify|taxi|alojamiento|hospedaje)\b/],
  ['Insumos y herramientas', /\b(tornillos?|clavos?|pernos?|brocas?|discos? de corte|pinturas?|brochas?|rodillos?|cintas?|silicona|adhesivos?|guantes|lijas?|cables?|enchufes?|martillo|alicate|destornillador)\b/],
  ['Vehículos y mantención', /\b(neumaticos?|filtro de aceite|pastillas de freno|bateria|lavado auto|alineacion|balanceo)\b/],
  ['Computación y software', /\b(toner|cartucho|tinta impresora|mouse|teclado|pendrive|disco duro|licencia)\b/],
  ['Fletes y despacho', /\b(despacho|envio|encomienda|flete|courier)\b/],
  ['Gastos generales', /\b(resmas?|papel|cuadernos?|lapices?|lapiz|archivadores?|corchetes?|carpetas?|sobres?|detergente|cloro|lavaloza|toalla|papel higienico|bolsas de basura|cafe|azucar|agua mineral)\b/],
];

const mayoria = (bs: Boleta[]) => {
  const n = new Map<string, number>();
  for (const b of bs) n.set(b.categoria, (n.get(b.categoria) ?? 0) + 1);
  const [mejor, segundo] = [...n].sort((a, b) => b[1] - a[1]);
  return mejor && (!segundo || mejor[1] > segundo[1] * 2) ? { categoria: mejor[0], veces: mejor[1], total: bs.length } : null;
};
const veces = (n: number) => (n === 1 ? 'una boleta' : `${n} boletas`);

/** Categoría sugerida para una boleta, con el motivo. `previas` son las boletas que el usuario ya clasificó. */
export function sugerirBoleta(b: Boleta, previas: Boleta[]): Propuesta | null {
  const hechas = previas.filter(decidida);
  const rut = limpiarRUT(b.rutEmisor);
  if (rut) {
    const m = mayoria(hechas.filter(p => limpiarRUT(p.rutEmisor) === rut));
    if (m) return { categoria: m.categoria, motivo: `Ya clasificaste ${veces(m.veces)} de este RUT como ${m.categoria}.`, fuerza: 'alta' };
  }
  const nombre = texto(b.comercio).trim();
  if (nombre.length >= 3) {
    const m = mayoria(hechas.filter(p => texto(p.comercio).trim() === nombre));
    if (m) return { categoria: m.categoria, motivo: `Ya clasificaste ${veces(m.veces)} de ${b.comercio} como ${m.categoria}.`, fuerza: 'alta' };
    const p = sugerirCategoria(b.comercio, PLAN, hechas.map(h => ({ nombre: h.comercio, categoria: h.categoria })));
    if (p) return p;
  }
  const t = texto(b.detalle);
  for (const [cat, re] of PRODUCTO) {
    const m = t.match(re);
    if (m) return { categoria: cat, motivo: `La boleta dice "${m[0].trim()}".`, fuerza: 'media' };
  }
  return null;
}

/** Pone la categoría sugerida a las boletas recién subidas que no traen una. */
export function sugerirBandeja(items: ItemBandeja[], previas: Boleta[]): ItemBandeja[] {
  return items.map(x => {
    if (!x.boleta || x.boleta.categoria) return x;
    const p = sugerirBoleta(x.boleta, previas);
    return p ? { ...x, boleta: { ...x.boleta, categoria: p.categoria }, sugerida: { categoria: p.categoria, motivo: p.motivo, fuerza: p.fuerza } } : x;
  });
}

/** Boletas que se pueden confirmar de una vez: categoría sugerida con fuerza alta (o elegida por el usuario), con fecha,
 *  total y comercio leídos, sin repetir y con el total sacado de la línea TOTAL. */
export function esSegura(x: ItemBandeja): boolean {
  const b = x.boleta;
  if (!b || x.repetido || !b.fecha || !(b.total > 0) || !b.comercio || !decidida(b)) return false;
  if (/No se encontró la línea TOTAL/.test(b.observacion)) return false;
  return !x.sugerida || x.sugerida.fuerza === 'alta';
}
