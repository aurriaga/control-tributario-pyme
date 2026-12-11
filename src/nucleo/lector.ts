// Lector de documentos: recibe cualquier archivo, lo extrae, reconoce qué es y lo envía al lector que corresponde.
import { extraer, type Servicios, type Formato } from './extraer';
import { clasificar, NOMBRE_TIPO, type Clasificacion } from './clasificar';
import { importarRCV, importarResumenRCV, type Documento, type Empresa } from './rcv';
import { leerF29, leerF29Carpeta, controlF29, type F29 } from './f29';
import { leerLibroDiario, type LibroLeido } from './libroDiario';
import { leerCartola, type Movimiento } from './cartola';
import { leerLibroRemuneraciones, leerHonorarios, type LibroRemuneraciones, type InformeHonorarios } from './remuneraciones';
import { leerXmlDTE, dteADocumentos, leerFacturaTexto, documentoFactura } from './dte';
import { leerBoleta, nuevaBoleta, type Boleta } from './boletas';
import { leerF22, type F22 } from './f22';

export type Estado = 'leido' | 'reconocido' | 'otra_empresa' | 'no_reconocido' | 'error';

export interface ResultadoLectura {
  archivo: string;
  formato: Formato;
  clasificacion: Clasificacion;
  estado: Estado;
  titulo: string;           // "RCV de ventas, julio 2026"
  mensaje: string;          // qué se hizo, en lenguaje simple
  avisos: string[];
  documentos: Documento[];  // documentos del RCV leídos
  f29?: F29;                // formulario 29 leído
  f29s?: F29[];             // los F29 de una carpeta tributaria
  libroDiario?: LibroLeido; // Libro Diario de otro sistema (se usa en la contabilidad solo si el usuario lo pide)
  movimientos?: Movimiento[];   // movimientos de una cartola
  libro?: LibroRemuneraciones;  // libro de remuneraciones del mes
  honorarios?: InformeHonorarios;
  boletas?: Boleta[];           // gastos con boleta leídos de una foto, un PDF o un XML
  f22?: F22;                    // formulario 22 leído
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export function periodoLegible(p: string): string {
  const m = p.match(/^(\d{4})-(\d{2})$/);
  return m ? `${MESES[Number(m[2]) - 1]} ${m[1]}` : p;
}

export interface Contexto { empresas: Empresa[]; clavesExistentes: Set<string>; servicios?: Servicios }

export async function leerArchivo(nombre: string, bytes: Uint8Array, ctx: Contexto): Promise<ResultadoLectura> {
  let contenido;
  try { contenido = await extraer(nombre, bytes, ctx.servicios); }
  catch (e) {
    const cl = clasificar(nombre, { formato: 'vacio', texto: '', hojas: [], ocr: false });
    return { archivo: nombre, formato: 'vacio', clasificacion: cl, estado: 'error', titulo: 'No se pudo leer',
      mensaje: `No se pudo abrir el archivo (${(e as Error).message}).`, avisos: [], documentos: [] };
  }
  const cl = clasificar(nombre, contenido);
  const avisos = contenido.aviso ? [contenido.aviso] : [];
  const extra = [cl.banco, cl.periodo && periodoLegible(cl.periodo)].filter(Boolean).join(', ');
  const titulo = NOMBRE_TIPO[cl.tipo] + (extra ? `, ${extra}` : '');
  const res: ResultadoLectura = { archivo: nombre, formato: contenido.formato, clasificacion: cl, estado: 'reconocido', titulo, mensaje: '', avisos, documentos: [] };

  if (cl.tipo === 'DESCONOCIDO') {
    res.estado = 'no_reconocido';
    res.mensaje = `${cl.motivo} Se esperaba un RCV, cartola, F29, F22, factura, boleta, libro de remuneraciones, boletas de honorarios o Libro Diario.`;
    return res;
  }
  const registrada = ctx.empresas.some(e => e.rut === cl.rutEmpresa);
  if (cl.rutEmpresa && !registrada) {
    res.estado = 'otra_empresa';
    res.mensaje = `Es de la empresa RUT ${cl.rutEmpresa}, que no está registrada. No se carga, para no mezclarla con ${ctx.empresas[0]?.rut ?? 'la empresa activa'}.`;
    return res;
  }
  if (cl.tipo === 'RCV_RESUMEN') {
    const r = importarResumenRCV(nombre, contenido.texto, { empresas: ctx.empresas, clavesExistentes: ctx.clavesExistentes });
    res.avisos.push(...r.avisos.filter(a => !a.startsWith('Duplicado')));
    if (r.error) { res.estado = 'error'; res.mensaje = r.error; return res; }
    res.titulo = `Resumen del RCV de ${r.libro === 'COMPRA' ? 'compras' : 'ventas'}${cl.periodo ? ', ' + periodoLegible(cl.periodo) : ''}`;
    res.estado = r.documentos.length ? 'leido' : 'reconocido';
    res.documentos = r.documentos;
    res.mensaje = r.mensaje;
    return res;
  }
  if (cl.tipo === 'RCV_COMPRA' || cl.tipo === 'RCV_VENTA') {
    const r = importarRCV(nombre, contenido.texto, { empresas: ctx.empresas, clavesExistentes: ctx.clavesExistentes });
    res.avisos.push(...r.avisos.filter(a => !a.startsWith('Duplicado')));
    if (r.error) { res.estado = 'error'; res.mensaje = r.error; return res; }
    res.estado = 'leido';
    res.documentos = r.documentos;
    const n = r.documentos.length;
    res.mensaje = (n === 0 ? 'Ningún documento nuevo' : n === 1 ? '1 documento cargado' : `${n} documentos cargados`)
      + (r.duplicados ? `, ${r.duplicados === 1 ? '1 repetido omitido' : r.duplicados + ' repetidos omitidos'}` : '')
      + (r.lineasInvalidas ? `, ${r.lineasInvalidas} líneas sin tipo, folio o fecha` : '') + '.';
    return res;
  }
  if (cl.tipo === 'REMUNERACIONES') {
    const r = leerLibroRemuneraciones(nombre, contenido);
    if (!r.dato) { res.estado = 'error'; res.mensaje = r.mensaje; return res; }
    res.estado = 'leido'; res.libro = r.dato; res.mensaje = r.mensaje;
    res.titulo = `Libro de remuneraciones, ${periodoLegible(r.dato.periodo)}`;
    const malas = r.dato.trabajadores.filter(t => t.control !== 'OK');
    if (malas.length) res.avisos.push(...malas.slice(0, 3).map(t => `${t.nombre || t.rut}: ${t.control.replace('Revisar: ', '')}.`));
    return res;
  }
  if (cl.tipo === 'HONORARIOS') {
    const r = leerHonorarios(nombre, contenido);
    if (!r.dato) { res.estado = 'error'; res.mensaje = r.mensaje; return res; }
    res.estado = 'leido'; res.honorarios = r.dato; res.mensaje = r.mensaje;
    res.titulo = `Boletas de honorarios recibidas, ${r.dato.anio}`;
    return res;
  }
  if (cl.tipo === 'CARTOLA') {
    const c = leerCartola(nombre, contenido, cl.banco);
    res.avisos.push(...c.avisos);
    if (!c.movimientos.length) { res.mensaje = c.mensaje; return res; }
    // Sin saldos ni número de cuenta no se puede comprobar contra el banco ni saber si cada monto sale o entra:
    // suele ser una planilla de trabajo con movimientos copiados, no la cartola del banco.
    if (!c.cuenta && c.movimientos.every(m => m.saldo === null)) {
      res.titulo = 'Listado de movimientos sin saldo';
      res.mensaje = `Tiene ${c.movimientos.length} movimientos, pero no trae saldos ni número de cuenta, así que no se puede cuadrar con el banco. No se cargó: usa la cartola descargada del banco.`;
      return res;
    }
    res.estado = 'leido';
    res.movimientos = c.movimientos;
    res.titulo = `Cartola${cl.banco ? ' ' + cl.banco : ''}${c.cuenta ? ', cuenta ' + c.cuenta : ''}${cl.periodo ? ', ' + periodoLegible(cl.periodo) : ''}`;
    res.mensaje = c.mensaje + (c.cuadra === false ? ' Los saldos no cuadran: revisa los avisos.' : '');
    return res;
  }
  if (cl.tipo === 'CARPETA_TRIBUTARIA') {
    const fs = leerF29Carpeta(contenido.texto, nombre);
    if (!fs.length) { res.mensaje = 'Es una carpeta tributaria, pero no trae formularios 29 legibles (¿es un PDF escaneado?).'; return res; }
    const per = fs.map(f => f.periodo).sort();
    res.estado = 'leido'; res.f29s = fs;
    res.titulo = `Carpeta tributaria: ${fs.length} F29`;
    res.mensaje = `Trae ${fs.length} formularios 29, de ${periodoLegible(per[0])} a ${periodoLegible(per[per.length - 1])}. Se cargaron para cuadrar el IVA y armar el borrador; la contabilidad usa solo los de sus meses.`;
    for (const f of fs) for (const o of controlF29(f)) res.avisos.push(`${periodoLegible(f.periodo)}: ${o}`);
    return res;
  }
  if (cl.tipo === 'LIBRO_DIARIO') {
    const l = leerLibroDiario(contenido);
    if (!l.dato) { res.estado = 'error'; res.mensaje = l.mensaje; return res; }
    res.estado = 'leido'; res.libroDiario = l.dato;
    res.titulo = `Libro Diario, ${periodoLegible(l.dato.desde.slice(0, 7))} a ${periodoLegible(l.dato.hasta.slice(0, 7))}`;
    res.mensaje = `${l.mensaje} No se cargó nada todavía: con "Usar este libro" sus asientos reemplazan a los automáticos hasta su última fecha.`;
    res.avisos.push(...l.dato.avisos);
    return res;
  }
  if (cl.tipo === 'F29') {
    const f = leerF29(contenido.texto, nombre);
    if (!f) { res.mensaje = 'Es un F29, pero no se encontró el período (casillero 15). Descárgalo de nuevo desde el SII como formulario compacto.'; return res; }
    const $ = (n?: number) => '$' + Math.round(n ?? 0).toLocaleString('de-DE');
    res.estado = 'leido';
    res.f29 = f;
    res.mensaje = `F29 ${f.tipo ? f.tipo.toLowerCase() + ' ' : ''}presentado el ${f.fechaPresentacion || '(sin fecha)'}: IVA a pagar ${$(f.codigos['089'])}, PPM ${$(f.codigos['062'])} y total pagado ${$(f.codigos['91'])}.`;
    res.avisos.push(...controlF29(f));
    return res;
  }
  if (cl.tipo === 'F22') {
    const f = leerF22(contenido.texto, nombre);
    if (!f || !f.lineas.length) { res.mensaje = 'Es un F22, pero no se pudieron leer sus códigos (¿es un PDF escaneado?). Descárgalo de nuevo desde el SII.'; return res; }
    res.estado = 'leido'; res.f22 = f;
    res.titulo = `Formulario 22, año tributario ${f.anioTributario || '(sin año)'}`;
    res.mensaje = `F22 ${f.tipo ? f.tipo.toLowerCase() + ' ' : ''}${f.folio ? `folio ${f.folio} ` : ''}con ${f.lineas.length} códigos leídos. Se ve en "IVA y F29", junto a los PPM pagados en el año.`;
    return res;
  }
  if (cl.tipo === 'FACTURA') {
    const $ = (n: number) => '$' + Math.round(n).toLocaleString('de-DE');
    if (/<TipoDTE>/.test(contenido.texto)) {
      const r = dteADocumentos(leerXmlDTE(contenido.texto), ctx.empresas, nombre);
      res.avisos.push(...r.avisos);
      if (!r.documentos.length) {
        res.estado = r.ajenos ? 'otra_empresa' : 'error';
        res.mensaje = r.ajenos ? 'La factura no es de la empresa activa (no la emitió ni la recibió). No se cargó.'
          : r.boletasEmitidas ? 'Son boletas emitidas por la empresa: las ventas con boleta entran con el resumen del RCV de ventas.' : 'El XML no trae facturas legibles.';
        return res;
      }
      const nuevos = r.documentos.filter(d => !ctx.clavesExistentes.has(d.clave)), d = r.documentos[0];
      res.estado = 'leido'; res.documentos = nuevos;
      res.titulo = r.documentos.length === 1 ? `Factura ${d.libro === 'VENTA' ? 'emitida' : 'recibida'} N° ${d.folio}` : `${r.documentos.length} facturas (XML del SII)`;
      res.mensaje = (nuevos.length === 0 ? 'Ya estaba cargada (el RCV o un archivo anterior la trae).'
        : r.documentos.length === 1 ? `Se cargó en ${d.libro === 'VENTA' ? 'ventas' : 'compras'}: ${d.razonSocial}, total ${$(d.total)}.`
        : `Se cargaron ${nuevos.length} documentos${nuevos.length < r.documentos.length ? ` (${r.documentos.length - nuevos.length} ya estaban)` : ''}.`)
        + (r.ajenos ? ` ${r.ajenos} de otras empresas no se cargaron.` : '');
      return res;
    }
    const r = leerFacturaTexto(contenido.texto, ctx.empresas);
    if (!r.campos) {
      if (r.ajena) { res.estado = 'otra_empresa'; res.mensaje = 'Ningún RUT de la factura es el de la empresa activa. No se cargó.'; return res; }
      res.mensaje = `Es una factura, pero no se pudo leer ${r.faltan.join(', ') || 'completa'}. Cárgala a mano en "Compras y ventas" o usa el XML que entrega el SII.`;
      return res;
    }
    const d = documentoFactura(r.campos, r.empresa, `PDF ${nombre}`);
    res.estado = 'leido';
    res.titulo = `Factura ${d.libro === 'VENTA' ? 'emitida' : 'recibida'} N° ${d.folio}`;
    if (ctx.clavesExistentes.has(d.clave)) { res.mensaje = 'Ya estaba cargada (el RCV o un archivo anterior la trae).'; return res; }
    res.documentos = [d];
    res.mensaje = `Se cargó en ${d.libro === 'VENTA' ? 'ventas' : 'compras'}: ${d.razonSocial}, total ${$(d.total)}. Se leyó del PDF: revisa las cifras (el XML del SII es más seguro).`;
    return res;
  }
  if (cl.tipo === 'BOLETA') {
    if (/<TipoDTE>/.test(contenido.texto)) {
      // Boleta electrónica en XML: si la emitió la empresa es una venta (entra con el resumen del RCV); si no, es un gasto
      const dtes = leerXmlDTE(contenido.texto);
      if (dtes.some(x => ctx.empresas.some(e => e.rut === x.rutEmisor))) { res.mensaje = 'Es una boleta emitida por la empresa: las ventas con boleta entran con el resumen del RCV de ventas.'; return res; }
      res.boletas = dtes.map(x => nuevaBoleta({ fecha: x.fechaEmision, total: x.total, numero: String(x.folio), comercio: x.razonEmisor, rutEmisor: x.rutEmisor, archivo: nombre, observacion: 'Leída del XML del SII.' }));
      res.estado = res.boletas.length ? 'leido' : 'error';
      res.mensaje = res.boletas.length ? 'Se cargó como gasto con boleta. Falta elegir la categoría y el medio de pago en "Gastos con boleta".' : 'El XML no trae boletas legibles.';
      return res;
    }
    const r = leerBoleta(contenido.texto, nombre);
    if (!r.boleta) { res.mensaje = `Parece una boleta, pero no se pudo leer ${r.faltan.join(' ni ')}. Agrégala a mano en "Gastos con boleta".`; return res; }
    const b = r.boleta;
    res.estado = 'leido'; res.boletas = [b];
    res.titulo = `Boleta${b.comercio ? ' de ' + b.comercio : ''}`;
    res.mensaje = `Se cargó como gasto con boleta: $${b.total.toLocaleString('de-DE')}${b.fecha ? ` del ${b.fecha.split('-').reverse().join('-')}` : ''}${b.medioPago !== 'Otro' ? `, pagada con ${b.medioPago.toLowerCase()}` : ''}.`
      + (r.faltan.length ? ` Falta ${r.faltan.join(' y ')}: complétalo en "Gastos con boleta".` : ' Revisa las cifras y elige la categoría en "Gastos con boleta".')
      + (b.observacion.replace('Leída de la imagen: revisa las cifras.', '').trim() ? ' ' + b.observacion.replace('Leída de la imagen: revisa las cifras.', '').trim() : '');
    return res;
  }
  res.mensaje = `${cl.motivo} Ya está reconocido, pero la app todavía no lo carga.`;
  return res;
}
