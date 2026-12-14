// Buscador de Riffo Junior en los datos de la propia empresa: busca por palabra (un nombre, un RUT, un folio, un monto)
// y entiende frases armadas con palabras contables ("facturas de Los Aromos de marzo", "pagos sobre 500 lucas este mes",
// "¿qué vence esta semana?", "movimientos sin clasificar de noviembre"). Busca en las facturas, las boletas, el banco,
// los F29 y lo subido que está en este navegador. No envía nada.
import { signoDoc, type Documento } from './rcv';
import type { Movimiento } from './cartola';
import type { Boleta } from './boletas';
import type { F29 } from './f29';
import { tituloItem, type ItemBandeja } from './bandeja';
import { cartera } from './cartera';
import { categoriaDe } from './contabilidad';
import { montoDe, fechaDe } from './asientosAyuda';
import { texto } from './sugerir';
import type { Accion, Respuesta, Vista } from './asistente';

export interface DatosBusqueda {
  empresa: { rut: string }; docs: Documento[]; movs: Movimiento[]; f29s: F29[];
  boletas?: Boleta[]; bandeja?: ItemBandeja[]; provCategoria?: Record<string, string>;
}
export type Clase = 'doc' | 'boleta' | 'mov' | 'f29' | 'bandeja';
export type EstadoBuscado = 'pendiente' | 'pagado' | 'vencido' | 'vence' | 'sinClasificar' | 'anulado';
export interface Filtro {
  clases: Clase[];                 // lo que nombró la frase (vacío: todo)
  libro?: 'VENTA' | 'COMPRA';
  sentido?: 'cargo' | 'abono';
  desde?: string; hasta?: string; periodo?: string;   // fechas AAAA-MM-DD y cómo decirlo
  min?: number; max?: number; exacto?: number;
  estado?: EstadoBuscado;
  rut?: string; folio?: number;
  palabras: string[];              // nombres o glosas a buscar
  verbo: boolean;                  // pidió buscar ("busca", "muéstrame", "lista")
  nombro: boolean;                 // nombró qué buscar (facturas, boletas, movimientos, F29, lo subido o gastos)
  gasto: boolean;                  // habla de gastos (compras y boletas)
}

// ------------------------------------------------------------------ fechas
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIA = 86400000;
const ms = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
const iso = (n: number) => new Date(n).toISOString().slice(0, 10);
const sumar = (d: string, n: number) => iso(ms(d) + n * DIA);
const finMes = (y: number, m: number) => iso(Date.UTC(y, m, 0));          // m de 1 a 12
const lunes = (d: string) => sumar(d, -((new Date(ms(d)).getUTCDay() + 6) % 7));
const corta = (d: string) => d.split('-').reverse().join('-');
const mesTexto = (y: number, m: number) => `${MESES[m - 1]} de ${y}`;
const $ = (n: number) => (Math.round(n) < 0 ? '−$' : '$') + Math.abs(Math.round(n)).toLocaleString('de-DE');

/** Período que dice la frase, en días. */
export function periodoDe(t: string, crudo: string, hoy: string): Pick<Filtro, 'desde' | 'hasta' | 'periodo'> {
  const y = Number(hoy.slice(0, 4)), m = Number(hoy.slice(5, 7));
  if (/ hoy /.test(t)) return { desde: hoy, hasta: hoy, periodo: 'hoy' };
  if (/ ayer /.test(t)) { const a = sumar(hoy, -1); return { desde: a, hasta: a, periodo: 'ayer' }; }
  if (/ (?:semana pasada|ultima semana) /.test(t)) { const l = sumar(lunes(hoy), -7); return { desde: l, hasta: sumar(l, 6), periodo: 'la semana pasada' }; }
  if (/ (?:proxima semana|semana que viene) /.test(t)) { const l = sumar(lunes(hoy), 7); return { desde: l, hasta: sumar(l, 6), periodo: 'la próxima semana' }; }
  if (/ (?:esta|la|en la|de la) semana /.test(t)) { const l = lunes(hoy); return { desde: l, hasta: sumar(l, 6), periodo: 'esta semana' }; }
  const ult = / ultim[oa]s (\d{1,3}) dias /.exec(t);
  if (ult) return { desde: sumar(hoy, -(Number(ult[1]) - 1)), hasta: hoy, periodo: `los últimos ${ult[1]} días` };
  const prox = / proxim[oa]s (\d{1,3}) dias /.exec(t);
  if (prox) return { desde: hoy, hasta: sumar(hoy, Number(prox[1])), periodo: `los próximos ${prox[1]} días` };
  if (/ mes pasado /.test(t)) { const [yy, mm] = m === 1 ? [y - 1, 12] : [y, m - 1]; return { desde: `${yy}-${String(mm).padStart(2, '0')}-01`, hasta: finMes(yy, mm), periodo: mesTexto(yy, mm) }; }
  // Un día: "el 15/03", "15-03-2026", "15 de marzo"
  const f = fechaDe(crudo.replace(/\b\d{1,2}\.?\d{3}\.?\d{3}-?[\dkK]\b/g, ' '), hoy);
  if (!f.supuesta && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(f.fecha)) return { desde: f.fecha, hasta: f.fecha, periodo: `el ${corta(f.fecha)}` };
  const anio = / (20\d\d) /.exec(t)?.[1];
  const im = MESES.findIndex(x => t.includes(` ${x} `));
  if (im >= 0) {
    const yy = anio ? Number(anio) : im + 1 > m ? y - 1 : y;               // "marzo" en diciembre es el marzo de este año; "diciembre" en marzo, el del año pasado
    return { desde: `${yy}-${String(im + 1).padStart(2, '0')}-01`, hasta: finMes(yy, im + 1), periodo: mesTexto(yy, im + 1) };
  }
  if (/ (?:este|del|el|en el|de este) mes /.test(t)) return { desde: `${hoy.slice(0, 7)}-01`, hasta: finMes(y, m), periodo: 'este mes' };
  if (anio) return { desde: `${anio}-01-01`, hasta: `${anio}-12-31`, periodo: anio };
  if (/ (?:este|del|el|en el) ano /.test(t)) return { desde: `${y}-01-01`, hasta: `${y}-12-31`, periodo: `este año` };
  return {};
}

// ------------------------------------------------------------------ montos
const NUM = String.raw`(\$?\s*(?:\d{1,3}(?:\.\d{3})+|\d+(?:[.,]\d+)?)\s*(?:millones|millon|mm|mil|palos?|lucas?|k\b|m\b)?|un (?:palo|luca|millon))`;
const monto = (s: string) => montoDe(s.replace(/\bun (palo|luca|millon)\b/, '1 $1'));

function montosDe(b: string): Pick<Filtro, 'min' | 'max' | 'exacto'> {
  const entre = new RegExp(String.raw`entre\s+${NUM}\s+y\s+${NUM}`).exec(b);
  if (entre) { const a = monto(entre[1]), z = monto(entre[2]); if (a !== null && z !== null) return { min: Math.min(a, z), max: Math.max(a, z) }; }
  const out: Pick<Filtro, 'min' | 'max' | 'exacto'> = {};
  const min = new RegExp(String.raw`(?:sobre|mas de|mayor(?:es)? (?:a|que)|superior(?:es)? a|arriba de|desde|al menos|por lo menos)\s+(?:los\s+)?${NUM}`).exec(b);
  const max = new RegExp(String.raw`(?:bajo|menos de|menor(?:es)? (?:a|que)|inferior(?:es)? a|hasta|por debajo de|maximo)\s+(?:los\s+)?${NUM}`).exec(b);
  if (min) { const v = monto(min[1]); if (v !== null) out.min = v; }
  if (max) { const v = monto(max[1]); if (v !== null) out.max = v; }
  if (out.min === undefined && out.max === undefined) {
    const v = monto(b);
    if (v !== null) out.exacto = v;
  }
  return out;
}

// ------------------------------------------------------------------ la frase
const rutLimpio = (s: string) => s.replace(/[^0-9kK]/g, '').toLowerCase();
// Palabras que dan forma a la frase pero no son un nombre que buscar
const STOP = new Set((
  'que cual cuales cuanto cuanta cuantos cuantas como donde cuando quien quienes por para con sin los las del una uno unos unas el la de en y o a se me mi mis tu tus es son '
  + 'lo le les al hay tiene tienen tengo tenemos esta este estos estas esa ese eso ver veo dame dime muestra muestrame mostrar mostrame lista listame listar busca buscar buscame '
  + 'encuentra encontrar encuentrame ensename todo todos todas algun alguna algunos algunas mas menos sobre bajo entre desde hasta mayor mayores menor menores superior inferior '
  + 'arriba debajo maximo minimo monto montos total totales suma plata pesos peso lucas luca palos palo mil millon millones gambas '
  + 'factura facturas documento documentos nota notas credito debito boleta boletas voucher vouchers ticket tickets movimiento movimientos banco bancos cartola cartolas '
  + 'cargo cargos abono abonos deposito depositos transferencia transferencias pago pagos pague pagamos pagaron pagado pagada pagadas pagados cobro cobros cobre cobramos cobrado cobrada cobradas '
  + 'giro giros retiro retiros salida salidas ingreso ingresos entrada entradas compra compras compre compramos venta ventas vendi vendimos proveedor proveedores cliente clientes '
  + 'gasto gastos gaste gastamos gastado emitida emitidas recibida recibidas f29 formulario formularios subido subidos subida subidas bandeja '
  + 'pendiente pendientes pagar cobrar impaga impagas impago impagos debo debe deben debemos adeudado vencida vencidas vencido vencidos vence vencen vencer vencimiento vencimientos '
  + 'atrasada atrasadas atrasado atrasados moroso morosos mora clasificar clasificado clasificados clasificada clasificadas identificar revisar categoria anulada anuladas anulado anulados '
  + 'hoy ayer semana semanas mes meses ano anos dia dias pasado pasada proximo proxima proximos proximas ultimo ultima ultimos ultimas que viene '
  + 'folio numero nro rut iva neto exento empresa nuestra nuestro nuestros nuestras cosa cosas algo registro registros dato datos'
).split(' ').concat(MESES));
const raiz = (w: string) => (w.length > 5 && w.endsWith('es') ? w.slice(0, -2) : w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w);

/** Lo que pide la frase, sin mirar los datos. */
export function entenderFrase(pregunta: string, hoy: string): Filtro {
  const t = texto(pregunta);
  const b = pregunta.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const f: Filtro = { clases: [], palabras: [], verbo: false, nombro: false, gasto: false };
  const has = (re: RegExp) => re.test(t);
  // Qué buscar
  if (has(/ (?:facturas?|documentos?|notas? de (?:credito|debito)|dte|compras?|ventas?|proveedor(?:es)?|clientes?|emitidas?|recibidas?) /)) f.clases.push('doc');
  if (has(/ (?:boletas?|vouchers?|tickets?) /) && !has(/ boletas? de honorarios? /)) f.clases.push('boleta');
  if (has(/ (?:movimientos?|banco|cartolas?|cargos?|abonos?|depositos?|transferencias?|pagos?|cobros?|giros?|retiros?|salidas?|entradas?) /)) f.clases.push('mov');
  if (has(/ (?:f29|f 29|formularios? 29) /)) f.clases.push('f29');
  if (has(/ (?:subid[oa]s?|bandeja) /)) f.clases.push('bandeja');
  if (has(/ (?:gast\w*) /)) { f.gasto = true; f.libro = 'COMPRA'; for (const c of ['doc', 'boleta'] as Clase[]) if (!f.clases.includes(c)) f.clases.push(c); }
  f.nombro = f.clases.length > 0;
  if (has(/ (?:ventas?|vendi\w*|clientes?|por cobrar|me deben|nos deben|emitidas?) /)) f.libro = 'VENTA';
  else if (has(/ (?:compras?|compre|compramos|proveedor(?:es)?|por pagar|debo|debemos|recibidas?) /)) f.libro = 'COMPRA';
  if (has(/ (?:cargos?|pagos?|pague|pagamos|giros?|retiros?|salidas?|transferi) /) && !has(/ (?:facturas?|documentos?) (?:\w+ )?(?:pagad|por pagar)/)) f.sentido = 'cargo';
  if (has(/ (?:abonos?|depositos?|cobros?|ingresos?|entradas?|me pagaron|nos pagaron) /)) f.sentido = f.sentido ? undefined : 'abono';
  // Estado
  if (has(/ (?:vencid[oa]s?|atrasad[oa]s?|morosos?|en mora) /)) f.estado = 'vencido';
  else if (has(/ (?:vence|vencen|vencer|vencimientos?) /)) f.estado = 'vence';
  else if (has(/ (?:sin clasificar|por clasificar|sin identificar|sin categoria|por revisar) /)) f.estado = 'sinClasificar';
  else if (has(/ (?:anulad[oa]s?) /)) f.estado = 'anulado';
  else if (has(/ (?:pendientes?|por pagar|por cobrar|impag[oa]s?|me deben|nos deben|debo|debemos|adeudad\w*) /)) f.estado = 'pendiente';
  else if (has(/ (?:pagad[oa]s|cobrad[oa]s|canceladas) /)) f.estado = 'pagado';
  f.verbo = has(/ (?:busca\w*|encuentra\w*|muestra\w*|mostrar|lista\w*|ensena\w*|donde (?:esta|estan)) /) || /^\s*ver\b/.test(b);
  // Período, RUT, folio y montos
  Object.assign(f, periodoDe(t, pregunta, hoy));
  let resto = b;
  const rut = /\b(\d{1,2}\.?\d{3}\.?\d{3})-?([\dk])\b/.exec(resto);
  if (rut) { f.rut = rutLimpio(rut[0]); resto = resto.replace(rut[0], ' '); }
  const folio = /(?:folio|n°|nº|numero|nro\.?|n\.)\s*(\d{1,10})\b/.exec(resto) ?? /(?:factura|boleta|nota de credito|documento)\s+(\d{1,10})\b(?![.,]\d|\s*(?:mil|lucas?|palos?|millones|millon|k\b))/.exec(resto);
  if (folio) { f.folio = Number(folio[1]); resto = resto.replace(folio[0], ' '); }
  resto = resto.replace(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/g, ' ').replace(/\b(?:ultim|proxim)[oa]s \d{1,3} dias\b/g, ' ')
    .replace(/(?<![\d.$])\b20\d\d\b(?![.,]\d|\s*(?:mil|lucas?|palos?|millones|millon|k\b))/g, ' ');      // el año no es un monto
  Object.assign(f, montosDe(resto));
  // Lo que queda son nombres o glosas
  f.palabras = [...new Set(texto(resto.replace(new RegExp(NUM, 'g'), ' ')).trim().split(' ').filter(w => w.length >= 3 && !/^\d+$/.test(w) && !STOP.has(w)))];
  // El estado dice qué se busca cuando la frase no lo nombró
  if (f.libro && !f.clases.includes('doc')) f.clases.push('doc');
  if (!f.clases.length && f.estado && f.estado !== 'sinClasificar') f.clases.push('doc');
  return f;
}

// ------------------------------------------------------------------ los datos
interface Resultado { clase: Clase; fecha: string; titulo: string; monto: number; nota: string; libro?: 'VENTA' | 'COMPRA'; sentido?: 'cargo' | 'abono'; orden: number }
const TIPOS: Record<number, string> = { 33: 'Factura', 34: 'Factura exenta', 46: 'Factura de compra', 56: 'Nota de débito', 61: 'Nota de crédito', 110: 'Factura de exportación', 111: 'Nota de débito de exportación', 112: 'Nota de crédito de exportación', 39: 'Boleta', 41: 'Boleta exenta', 40: 'Liquidación factura', 43: 'Liquidación factura' };
const tipoDoc = (n: number) => TIPOS[n] ?? `Documento tipo ${n}`;

/** ¿Calza cada palabra con el texto? (por el comienzo de una palabra, sin plurales). */
const calza = (hay: string, palabras: string[]) => palabras.every(w => hay.includes(w.length < 4 ? ` ${w} ` : ` ${raiz(w)}`));   // "pro" no calza con "proveedor"

function buscarTodo(f: Filtro, d: DatosBusqueda, hoy: string, palabras: string[]): Resultado[] {
  const out: Resultado[] = [];
  const quiere = (c: Clase) => (f.clases.length ? f.clases.includes(c) : f.estado === 'sinClasificar' ? c !== 'doc' && c !== 'f29' : true);
  const enRango = (fecha: string) => (!f.desde || fecha >= f.desde) && (!f.hasta || fecha <= f.hasta);
  const enMonto = (n: number) => { const a = Math.abs(n); return (f.min === undefined || a >= f.min) && (f.max === undefined || a <= f.max) && (f.exacto === undefined || Math.abs(a - f.exacto) <= 1); };
  const porRut = (r: string) => !f.rut || rutLimpio(r).includes(f.rut);

  if (quiere('doc')) {
    const c = cartera(d.docs, hoy, { empresa: d.empresa.rut });
    const filas = new Map([...c.cobrar.filas, ...c.pagar.filas].map(x => [x.clave, x]));
    // "¿qué vence…?" sin período: los próximos 7 días
    const [vd, vh] = f.estado === 'vence' ? [f.desde && f.desde > hoy ? f.desde : hoy, f.hasta ?? sumar(hoy, 7)] : ['', ''];
    for (const x of d.docs) {
      if (x.empresa !== d.empresa.rut) continue;
      if (f.estado === 'anulado' ? x.estado !== 'ANULADA' : x.estado === 'ANULADA') continue;
      if (f.libro && x.libro !== f.libro) continue;
      if (f.estado === 'pendiente' && x.estado !== 'POR PAGAR' && x.estado !== 'POR COBRAR') continue;
      if (f.estado === 'pagado' && x.estado !== 'PAGADA' && x.estado !== 'COBRADA') continue;
      if (f.estado === 'sinClasificar' && (x.libro !== 'COMPRA' || categoriaDe(x, d.provCategoria ?? {}))) continue;
      const fila = filas.get(x.clave);
      if (f.estado === 'vencido' && !(fila && fila.diasAtraso > 0)) continue;
      if (f.estado === 'vence' && !(fila && fila.diasAtraso === 0 && fila.saldo > 0 && fila.vence >= vd && fila.vence <= vh)) continue;
      const fecha = f.estado === 'vence' ? fila!.vence : x.fechaEmision;
      if (f.estado !== 'vence' && !enRango(fecha)) continue;
      if (!enMonto(x.total) || !porRut(x.rutContraparte) || (f.folio !== undefined && x.folio !== f.folio)) continue;
      const cat = x.libro === 'COMPRA' ? categoriaDe(x, d.provCategoria ?? {}) : '';
      if (!calza(texto(`${x.razonSocial} ${tipoDoc(x.tipoDoc)} ${cat} ${x.observacion}`), palabras)) continue;
      const pend = x.estado === 'POR PAGAR' || x.estado === 'POR COBRAR';
      const nota = fila?.diasAtraso ? `vencida hace ${fila.diasAtraso} día${fila.diasAtraso === 1 ? '' : 's'}`
        : pend ? `${x.estado.toLowerCase()}${fila ? `, vence el ${corta(fila.vence)}` : ''}` : x.estado.toLowerCase();
      out.push({ clase: 'doc', fecha, titulo: `${tipoDoc(x.tipoDoc)} N° ${x.folio} · ${x.razonSocial}${x.libro === 'VENTA' ? ' (venta)' : ''}`, monto: signoDoc(x.tipoDoc) * x.total, nota, libro: x.libro,
        orden: f.estado === 'vence' ? -ms(fecha) : f.estado === 'vencido' ? fila!.diasAtraso : ms(fecha) });
    }
  }
  if (quiere('mov') && f.estado !== 'pagado' && f.estado !== 'vence' && f.estado !== 'vencido' && f.estado !== 'anulado' && !f.folio && !(f.libro && !f.clases.includes('mov'))) {
    for (const m of d.movs) {
      const sentido = m.cargo > 0 ? 'cargo' : 'abono';
      if (f.sentido && f.sentido !== sentido) continue;
      if ((f.estado === 'sinClasificar' || f.estado === 'pendiente') && m.estado !== 'pendiente') continue;
      if (!enRango(m.fecha) || !enMonto(m.cargo || m.abono) || !porRut(`${m.descripcion} ${m.documento}`)) continue;
      if (!calza(texto(`${m.descripcion} ${m.documento} ${m.categoria ?? ''} ${m.banco}`), palabras)) continue;
      const nota = m.estado === 'pendiente' ? 'sin clasificar' : m.estado === 'conciliado' ? 'unido a su factura' : (m.categoria ?? 'clasificado');
      out.push({ clase: 'mov', fecha: m.fecha, titulo: `${m.descripcion || 'Movimiento'}${m.banco ? ` · ${m.banco}` : ''}`, monto: m.cargo ? -m.cargo : m.abono, nota: `${sentido}, ${nota}`, sentido, orden: ms(m.fecha) });
    }
  }
  if (quiere('boleta') && (!f.estado || f.estado === 'sinClasificar' || f.estado === 'anulado') && f.libro !== 'VENTA' && !f.sentido) {
    for (const x of d.boletas ?? []) {
      if (f.estado === 'anulado' ? x.estado !== 'ANULADA' : x.estado === 'ANULADA') continue;
      if (f.estado === 'sinClasificar' && x.categoria) continue;
      if (!enRango(x.fecha) || !enMonto(x.total) || !porRut(x.rutEmisor) || (f.folio !== undefined && Number(x.numero) !== f.folio)) continue;
      if (!calza(texto(`${x.comercio} ${x.detalle} ${x.categoria} ${x.tipo} ${x.medioPago}`), palabras)) continue;
      out.push({ clase: 'boleta', fecha: x.fecha, titulo: `${x.tipo}${x.numero ? ` N° ${x.numero}` : ''} · ${x.comercio || 'sin comercio'}`, monto: x.total, nota: x.categoria || 'sin categoría', orden: ms(x.fecha) });
    }
  }
  if (quiere('f29') && !f.estado && !f.libro && !f.sentido && !f.rut) {
    for (const x of d.f29s) {
      const ini = `${x.periodo}-01`, fin = finMes(Number(x.periodo.slice(0, 4)), Number(x.periodo.slice(5, 7)));
      if ((f.desde && fin < f.desde) || (f.hasta && ini > f.hasta)) continue;
      const total = x.codigos['91'] ?? 0;
      if (!enMonto(total) || (f.folio !== undefined && Number(x.folio) !== f.folio)) continue;
      if (palabras.length && !calza(texto(`f29 formulario 29 ${x.tipo}`), palabras)) continue;
      if (!f.clases.includes('f29') && !palabras.length && f.min === undefined && f.max === undefined && f.exacto === undefined && f.folio === undefined) continue;   // un F29 aparece solo si se pide
      out.push({ clase: 'f29', fecha: ini, titulo: `F29 de ${mesTexto(Number(x.periodo.slice(0, 4)), Number(x.periodo.slice(5, 7)))} (folio ${x.folio})`, monto: total, nota: 'total pagado', orden: ms(ini) });
    }
  }
  if (quiere('bandeja') && (!f.estado || f.estado === 'sinClasificar') && !f.sentido) {
    for (const x of d.bandeja ?? []) {
      const fecha = x.boleta?.fecha ?? x.doc?.fechaEmision ?? x.subido.slice(0, 10), total = x.boleta?.total ?? x.doc?.total ?? 0;
      if (f.libro && x.doc?.libro !== f.libro && !(f.libro === 'COMPRA' && x.boleta)) continue;
      if (!enRango(fecha) || !enMonto(total) || !porRut(x.boleta?.rutEmisor ?? x.doc?.rutContraparte ?? '')) continue;
      if (!calza(texto(`${tituloItem(x)} ${x.archivo}`), palabras)) continue;
      out.push({ clase: 'bandeja', fecha, titulo: tituloItem(x), monto: total, nota: 'subido, falta pasarlo a los libros', orden: ms(fecha) });
    }
  }
  return out.sort((a, b) => b.orden - a.orden);
}

// ------------------------------------------------------------------ la respuesta
const NOMBRE: Record<Clase, [string, string]> = { doc: ['documento', 'documentos'], boleta: ['boleta', 'boletas'], mov: ['movimiento del banco', 'movimientos del banco'], f29: ['F29', 'F29'], bandeja: ['documento subido', 'documentos subidos'] };
const IR: Record<Clase, [string, Vista]> = { doc: ['Ver compras y ventas', 'documentos'], boleta: ['Ver boletas y gastos', 'gastos'], mov: ['Ver el banco', 'banco'], f29: ['Ver IVA y F29', 'iva'], bandeja: ['Revisar lo subido', 'cargar'] };
const cuantos = (n: number, c: Clase) => `${n} ${NOMBRE[c][n === 1 ? 0 : 1]}`;

/** Cómo decir lo que se buscó: el sustantivo (singular y plural) y el resto ("con "aromos" en marzo de 2026"). */
function queDice(f: Filtro, n: number): string {
  const unica = f.clases.length === 1 ? f.clases[0] : null;
  const [uno, varios] = f.gasto ? ['gasto', 'gastos'] : unica === 'doc' && f.libro ? (f.libro === 'VENTA' ? ['documento de venta', 'documentos de venta'] : ['documento de compra', 'documentos de compra'])
    : unica === 'mov' && f.sentido ? (f.sentido === 'cargo' ? ['cargo del banco', 'cargos del banco'] : ['abono del banco', 'abonos del banco']) : unica ? NOMBRE[unica] : ['resultado', 'resultados'];
  const partes = [n === 1 ? uno : varios];
  const pend = f.libro === 'VENTA' ? 'por cobrar' : f.libro === 'COMPRA' ? 'por pagar' : 'por pagar o cobrar';
  if (f.estado) partes.push({ pendiente: pend, pagado: 'con su pago o cobro en el banco', vencido: 'con el plazo vencido', vence: n === 1 ? 'que vence' : 'que vencen', sinClasificar: 'sin clasificar', anulado: 'en estado anulado' }[f.estado]);
  if (f.palabras.length) partes.push(`con "${f.palabras.join(' ')}"`);
  if (f.rut) partes.push('de ese RUT');
  if (f.folio !== undefined) partes.push(`con folio ${f.folio}`);
  if (f.min !== undefined && f.max !== undefined) partes.push(`entre ${$(f.min)} y ${$(f.max)}`);
  else if (f.min !== undefined) partes.push(`desde ${$(f.min)}`);
  else if (f.max !== undefined) partes.push(`hasta ${$(f.max)}`);
  else if (f.exacto !== undefined) partes.push(`por ${$(f.exacto)}`);
  if (f.periodo) partes.push(/^(?:hoy|ayer|esta|la|los|este|el) /.test(`${f.periodo} `) ? f.periodo : `en ${f.periodo}`);
  else if (f.estado === 'vence') partes.push('en los próximos 7 días');
  return partes.join(' ');
}

/** ¿La frase pide buscar en los datos? (si no, la responden la ayuda, el glosario o las cifras de la empresa). */
function pideBuscar(f: Filtro, pregunta: string, conDato: string[], soloFuerte: boolean): boolean {
  const t = texto(pregunta);
  // Junto a un monto, "compré…" o "vendí…" es una operación para el asiento, salvo que pida un rango o un estado
  if (soloFuerte && !(f.verbo || f.min !== undefined || f.max !== undefined || f.rut || f.folio !== undefined || f.estado)) return false;
  if (/ (?:que es|que son|que significa|para que sirve|como (?:cargo|hago|se|subo|puedo|anulo|creo|clasifico)) /.test(t)) return false;
  // "¿cuándo vence la 29?", "¿qué vence del IVA?": son plazos del SII, no documentos
  if (/ cuando (?:vence|vencen|se paga|hay que) /.test(t) || (f.estado === 'vence' && / (?:f29|29|f22|22|dj|ddjj|iva|ppm|renta|patente|declaracion\w*|cotizaciones|previred|imposiciones) /.test(t))) return false;
  const preciso = f.rut !== undefined || f.folio !== undefined || f.min !== undefined || f.max !== undefined || conDato.length > 0
    || f.estado === 'vence' || f.estado === 'vencido' || f.estado === 'sinClasificar' || f.estado === 'anulado';
  const sinDato = f.palabras.length - conDato.length;
  if (f.verbo && sinDato >= 2 && !conDato.length && f.rut === undefined && f.folio === undefined && f.exacto === undefined) return false;   // "muestra lo declarado en…": no es buscar un nombre
  if (f.verbo) return f.clases.length > 0 || preciso || f.palabras.length > 0 || f.exacto !== undefined || !!f.desde;
  // "¿cuánto vendí este año?", "¿cuánto le debo a Los Aromos?": las responde la consulta de cifras, con su resumen
  if (/ (?:cuanto|cuanta) /.test(t) && !f.gasto && conDato.length === 0 && !f.min && !f.max) return false;
  if (/ (?:debo|debemos|deben|debe|adeud\w*) /.test(t) && !f.verbo) return false;
  if (f.exacto !== undefined && !f.nombro && !conDato.length && !f.rut && f.folio === undefined) return false;   // un monto suelto suele ser un cálculo
  if (sinDato >= 2) return false;      // varias palabras que no están en los datos: es otra pregunta
  if (conDato.length && f.palabras.length > conDato.length && !f.nombro) return false;   // "gastos rechazados", "pro pyme": términos, no nombres
  return preciso || (f.nombro && (!!f.desde || !!f.estado));
}

/** Busca en los datos de la empresa; null si la frase no es una búsqueda. */
export function buscarEnDatos(pregunta: string, d: DatosBusqueda, hoy = new Date().toISOString().slice(0, 10), o: { soloFuerte?: boolean } = {}): Respuesta | null {
  const f = entenderFrase(pregunta, hoy);
  // Las palabras que no aparecen en ningún dato no son nombres: se dejan fuera ("¿qué facturas me quedan?")
  const libre: Filtro = { clases: [], palabras: [], verbo: false, nombro: false, gasto: false };
  const conDato = f.palabras.filter(w => buscarTodo(libre, d, hoy, [w]).length > 0);
  if (!pideBuscar(f, pregunta, conDato, !!o.soloFuerte)) return null;
  const sinDato = f.palabras.filter(w => !conDato.includes(w));
  const palabras = f.verbo || conDato.length === 0 ? f.palabras : conDato;
  let r = buscarTodo(f, d, hoy, palabras);
  // "factura 1234": si no hay folio así, puede ser un monto
  if (!r.length && f.folio !== undefined && f.folio >= 1000) {
    const g = { ...f, folio: undefined, exacto: f.folio };
    const r2 = buscarTodo(g, d, hoy, palabras);
    if (r2.length) { r = r2; Object.assign(f, g); }
  }
  if (!r.length) {
    const lineas = [`No encontré ${queDice({ ...f, palabras }, 2)}.`];
    if (f.verbo && sinDato.length) lineas.push(`"${sinDato.join(' ')}" no aparece en tus datos: revisa cómo está escrito o prueba con parte del nombre.`);
    lineas.push('Busqué en las facturas, boletas, movimientos del banco, F29 y lo subido que están en este aparato.');
    return { texto: lineas.join('\n'), acciones: [] };
  }
  const clases = (['doc', 'boleta', 'mov', 'f29', 'bandeja'] as Clase[]).filter(c => r.some(x => x.clase === c));
  const lineas: string[] = [];
  if (clases.length === 1) {
    const c = clases[0], tot = r.reduce((s, x) => s + x.monto, 0);
    const suma = c === 'mov' && !f.sentido && r.some(x => x.sentido === 'cargo') && r.some(x => x.sentido === 'abono')
      ? `: cargos ${$(-r.filter(x => x.sentido === 'cargo').reduce((s, x) => s + x.monto, 0))} y abonos ${$(r.filter(x => x.sentido === 'abono').reduce((s, x) => s + x.monto, 0))}`
      : ` por ${$(Math.abs(tot))}`;
    lineas.push(`Encontré ${r.length} ${queDice({ ...f, palabras, clases: f.clases.length === 1 ? f.clases : [c] }, r.length)}${suma}.`);
    if (c === 'doc' && !f.libro && r.some(x => x.libro === 'VENTA') && r.some(x => x.libro === 'COMPRA')) {
      const lado = (l: 'VENTA' | 'COMPRA') => $(r.filter(x => x.libro === l).reduce((s, x) => s + x.monto, 0));
      lineas.push(`Por cobrar o de venta: ${lado('VENTA')}. Por pagar o de compra: ${lado('COMPRA')}.`);
    }
  } else {
    lineas.push(`Encontré ${r.length} ${queDice({ ...f, palabras, clases: [] }, r.length)}: ${clases.map(c => cuantos(r.filter(x => x.clase === c).length, c)).join(', ')}.`);
  }
  const MAX = 8;
  lineas.push(...r.slice(0, MAX).map(x => `• ${corta(x.fecha)} · ${x.titulo} · ${$(x.monto)} · ${x.nota}`));
  if (r.length > MAX) lineas.push(`…y ${r.length - MAX} más. Puedes afinar con un mes, un monto o un nombre.`);
  if (f.estado === 'vencido' && r.some(x => x.libro === 'VENTA')) lineas.push('Una factura impaga después de su plazo está en mora: la Ley 21.131 permite cobrar una comisión del 1% del saldo más interés corriente.');
  const acciones: Accion[] = clases.map(c => {
    const [etiqueta, vista] = c === 'doc' && (f.estado === 'vence' || f.estado === 'vencido' || f.estado === 'pendiente') ? ['Ver por cobrar y por pagar', 'cartera' as Vista]
      : c === 'mov' && r.some(x => x.clase === 'mov' && x.nota.endsWith('sin clasificar')) && f.estado ? ['Ir a Por clasificar', 'clasificar' as Vista] : IR[c];
    return { tipo: 'ir', etiqueta, vista };
  });
  return { texto: lineas.join('\n'), acciones };
}
