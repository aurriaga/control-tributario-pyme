// Carga diaria: bandeja de lo subido y estado del día, con datos ficticios.
import { describe, it, expect } from 'vitest';
import type { Documento } from './rcv';
import type { Movimiento } from './cartola';
import { nuevaBoleta } from './boletas';
import { aBandeja, confirmar, editarBoleta, editarFactura, observacionesItem, tituloItem } from './bandeja';
import { estadoDia, fechasRango, movimientoManual, reemplazarAnotados, sumarDias } from './estadoDia';

const EMP = '77.777.777-7';
const doc = (x: Partial<Documento>): Documento => ({
  libro: 'COMPRA', clave: `22.222.222-2|33|${x.folio ?? 1}`, empresa: EMP, tipoDoc: 33, folio: 1, fechaEmision: '2026-12-02', fechaRecepcion: '', rutContraparte: '22.222.222-2',
  razonSocial: 'PROVEEDOR FICTICIO', exento: 0, neto: 100000, iva: 19000, ivaNoRecuperable: 0, otrosImpuestos: 0, total: 119000, plazoDias: 30,
  estado: 'POR PAGAR', origen: 'prueba', observacion: '', periodoRCV: '2026-12', ...x,
});
const mov = (x: Partial<Movimiento>): Movimiento => ({ clave: x.clave ?? Math.random().toString(), cuenta: '0-000-1', banco: 'Prueba', fecha: '2026-12-10', descripcion: 'MOV',
  documento: '', cargo: 0, abono: 0, saldo: null, archivo: 'c.xlsx', estado: 'pendiente', ...x });
const HOY = '2026-12-11';

describe('bandeja de lo subido', () => {
  const bol = nuevaBoleta({ fecha: '2026-12-11', total: 5990, comercio: 'FERRETERÍA FICTICIA', medioPago: 'Débito' });
  const fac = doc({ folio: 7 });

  it('marca lo que ya estaba en los libros o en la bandeja', () => {
    const items = aBandeja({ archivo: 'foto.jpg', boletas: [bol], documentos: [fac] }, { claves: new Set([fac.clave]), boletas: new Set(), bandeja: [] }, HOY);
    expect(items.map(i => [i.tipo, i.repetido])).toEqual([['boleta', false], ['factura', true]]);
    expect(tituloItem(items[1])).toBe('Factura recibida N° 7: PROVEEDOR FICTICIO');
    expect(observacionesItem(items[1])[0]).toMatch(/Ya estaba cargado/);
    const otraVez = aBandeja({ archivo: 'foto2.jpg', boletas: [bol] }, { claves: new Set(), boletas: new Set(), bandeja: items }, HOY);
    expect(otraVez[0].repetido).toBe(true);
    expect(otraVez[0].id).not.toBe(items[0].id);   // no choca con el que ya espera en la bandeja
  });

  it('pide la categoría de la boleta y la recalcula al editar', () => {
    const [x] = aBandeja({ archivo: 'b.jpg', boletas: [bol] }, { claves: new Set(), boletas: new Set(), bandeja: [] }, HOY);
    expect(observacionesItem(x, HOY)).toContain('Falta la categoría del gasto.');
    const y = editarBoleta(x, { categoria: 'Materiales', total: 6990.4 });
    expect(y.boleta!.total).toBe(6990);
    expect(y.boleta!.id).toBe('2026-12-11|||6990');
    expect(observacionesItem(y, HOY)).not.toContain('Falta la categoría del gasto.');
    expect(editarFactura(y, { plazoDias: 60 })).toBe(y);   // a una boleta no se le cambia plazo
  });

  it('confirma sin duplicar y deja el resto esperando', () => {
    const items = aBandeja({ archivo: 'a.pdf', boletas: [bol], documentos: [fac, doc({ folio: 8 })] }, { claves: new Set(), boletas: new Set(), bandeja: [] }, HOY);
    const r = confirmar(items, [items[0].id, items[1].id], { boletas: [], docs: [fac] });
    expect(r.boletas).toHaveLength(1);
    expect(r.docs).toHaveLength(0);
    expect(r.omitidos).toBe(1);
    expect(r.resto.map(i => i.doc?.folio)).toEqual([8]);
    expect(editarFactura(items[2], { plazoDias: 45.6 }).doc!.plazoDias).toBe(46);
  });
});

describe('estado del día', () => {
  it('arma los rangos de fechas', () => {
    expect(fechasRango('hoy', HOY)).toEqual({ desde: HOY, hasta: HOY });
    expect(fechasRango('ayer', '2027-01-01')).toEqual({ desde: '2026-12-31', hasta: '2026-12-31' });
    expect(fechasRango('7dias', HOY)).toEqual({ desde: '2026-12-05', hasta: HOY });
    expect(fechasRango('mes', HOY, '2027-02')).toEqual({ desde: '2027-02-01', hasta: '2027-02-28' });
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('anota un movimiento a mano como cargo o abono, sin saldo', () => {
    const m = movimientoManual({ fecha: HOY, descripcion: '  Depósito cliente ', monto: 50000 }, 1);
    expect([m.abono, m.cargo, m.saldo, m.descripcion, m.clave]).toEqual([50000, 0, null, 'Depósito cliente', `MAN|${HOY}|50000|1`]);
    expect(movimientoManual({ fecha: HOY, descripcion: '', monto: -2500 }, 2)).toMatchObject({ cargo: 2500, abono: 0, descripcion: 'Movimiento anotado a mano' });
  });

  it('junta banco, conciliación, vencimientos, IVA y pendientes', () => {
    const docs = [
      doc({ folio: 1, libro: 'VENTA', clave: `${EMP}|33|1`, rutContraparte: '11.111.111-1', estado: 'POR COBRAR', fechaEmision: '2026-11-11' }),   // vence hoy
      doc({ folio: 2, fechaEmision: '2026-10-01', total: 59500, neto: 50000, iva: 9500, periodoRCV: '2026-10' }),                                    // atrasada
      doc({ folio: 3, libro: 'VENTA', clave: `${EMP}|33|3`, rutContraparte: '11.111.111-1', estado: 'COBRADA', fechaPago: '2026-12-09' }),          // cobrada en el banco
      doc({ folio: 4, estado: 'PAGADA', fechaPago: '2026-12-08', total: 23800, neto: 20000, iva: 3800 }),                                            // pagada, no aparece
    ];
    const movs = [
      mov({ fecha: '2026-12-09', abono: 119000, saldo: 500000 }),
      mov({ fecha: '2026-12-10', cargo: 1000, saldo: 499000, descripcion: 'COMISIÓN' }),
      mov({ cuenta: '0-000-2', fecha: '2026-12-01', saldo: 1000 }),
      movimientoManual({ fecha: HOY, descripcion: 'Anotado', monto: -500 }, 3),
    ];
    const bol = [nuevaBoleta({ fecha: '2026-12-11', total: 1000, medioPago: 'Efectivo' }), nuevaBoleta({ fecha: '2026-12-11', total: 2000, medioPago: 'Efectivo', categoria: 'Aseo' })];
    const e = estadoDia({ empresa: EMP, docs, f29s: [], movs, boletas: bol, bandeja: 2 }, HOY);
    expect(e.banco).toEqual({ saldo: 500000, fecha: '2026-12-10' });
    expect(e.diasSinCartola).toBe(1);
    expect(e.semana).toEqual({ conciliados: 1, porRevisar: 2, enTransito: 1 });   // cobro conciliado; comisión y anotado por revisar; pago del 8 en tránsito
    expect(e.cobrar).toEqual({ venceHoy: 119000, atrasado: 0, nAtrasadas: 0 });
    expect(e.pagar.nAtrasadas).toBe(1);
    expect(e.pagar.atrasado).toBe(59500);
    expect(e.iva).toEqual({ mes: '2026-12', debito: 38000, credito: 3800, neto: 34200 });
    expect(e.boletasSinCategoria).toBe(1);
    expect(e.bandeja).toBe(2);
  });

  it('sin cartola no inventa saldo', () => {
    const e = estadoDia({ empresa: EMP, docs: [], f29s: [], movs: [], boletas: [] }, HOY);
    expect([e.banco, e.diasSinCartola, e.iva.neto]).toEqual([null, null, 0]);
  });
});

describe('anotados a mano y cartola', () => {
  it('reemplaza el anotado por el de la cartola y conserva lo clasificado', () => {
    const a = { ...movimientoManual({ fecha: HOY, descripcion: 'Pago proveedor', monto: -119000 }, 9), estado: 'conciliado' as const, docs: ['22.222.222-2|33|1'] };
    const otro = movimientoManual({ fecha: HOY, descripcion: 'Otro', monto: -1 }, 10);
    const cartola = [mov({ fecha: HOY, cargo: 119000, clave: 'C1' }), mov({ fecha: HOY, abono: 5000, clave: 'C2' })];
    const r = reemplazarAnotados([a, otro], cartola);
    expect(r.reemplazados).toBe(1);
    expect(r.actuales).toEqual([otro]);
    expect(r.nuevos[0]).toMatchObject({ clave: 'C1', estado: 'conciliado', docs: ['22.222.222-2|33|1'] });
    expect(r.nuevos[1].estado).toBe('pendiente');
    expect(reemplazarAnotados([], cartola).nuevos).toBe(cartola);
  });
});
