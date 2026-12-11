// Cartera por cobrar y por pagar (paso 2 del plan), con datos ficticios.
import { describe, it, expect } from 'vitest';
import type { Documento } from './rcv';
import { cartera, porContraparte, carteraCSV } from './cartera';

const EMP = '77.777.777-7';
const doc = (x: Partial<Documento>): Documento => ({
  libro: 'VENTA', clave: `${EMP}|33|${x.folio ?? 1}`, empresa: EMP, tipoDoc: 33, folio: 1, fechaEmision: '2026-10-01', fechaRecepcion: '', rutContraparte: '11.111.111-1',
  razonSocial: 'CLIENTE FICTICIO', exento: 0, neto: 100000, iva: 19000, ivaNoRecuperable: 0, otrosImpuestos: 0, total: 119000, plazoDias: 30,
  estado: 'POR COBRAR', origen: 'prueba', observacion: '', periodoRCV: '2026-10', ...x,
});
const HOY = '2026-12-11';

describe('cartera', () => {
  const docs = [
    doc({ folio: 1, fechaEmision: '2026-10-01', plazoDias: 30 }),                     // venció el 31-10: 41 días
    doc({ folio: 2, fechaEmision: '2026-12-01', plazoDias: 15 }),                     // vence el 16-12: por vencer
    doc({ folio: 3, fechaEmision: '2026-12-10', plazoDias: 60 }),                     // al día, plazo sobre 30
    doc({ folio: 4, estado: 'COBRADA', fechaPago: '2026-11-01' }),                     // ya cobrada
    doc({ folio: 5, tipoDoc: 61, clave: `${EMP}|61|5`, total: 20000 }),                // nota de crédito: resta
    doc({ folio: 6, libro: 'COMPRA', clave: '22.222.222-2|33|6', estado: 'POR PAGAR', rutContraparte: '22.222.222-2', razonSocial: 'PROVEEDOR', fechaEmision: '2026-11-01', plazoDias: 0, total: 50000 }),
    doc({ folio: 7, libro: 'COMPRA', clave: '22.222.222-2|43|7', tipoDoc: 43, estado: 'POR PAGAR', total: 9000 }),   // liquidación-factura: no se paga
  ];
  const c = cartera(docs, HOY);

  it('separa lo por cobrar de lo por pagar y deja fuera lo cobrado', () => {
    expect(c.cobrar.filas.map(f => f.folio).sort()).toEqual([1, 2, 3, 5]);
    expect(c.cobrar.filas[0].folio).toBe(1);   // la más atrasada primero
    expect(c.pagar.filas.map(f => f.folio)).toEqual([6]);
  });
  it('calcula vencimiento, días de atraso, situación y tramo', () => {
    const f = (n: number) => c.cobrar.filas.find(x => x.folio === n)!;
    expect(f(1)).toMatchObject({ vence: '2026-10-31', diasAtraso: 41, situacion: 'Vencida', tramo: '31 a 60 días' });
    expect(f(2)).toMatchObject({ vence: '2026-12-16', situacion: 'Por vencer', diasAtraso: 0 });
    expect(f(3)).toMatchObject({ situacion: 'Al día', tramo: 'Al día' });
    expect(f(5)).toMatchObject({ situacion: 'Nota de crédito', saldo: -20000 });
  });
  it('avisa la Ley 21.131: plazo sobre 30 días o impaga pasados 30 días', () => {
    expect(c.cobrar.filas.find(x => x.folio === 3)!.alerta).toMatch(/sobre 30 días/);
    expect(c.pagar.filas[0].alerta).toMatch(/Impaga hace 40 días/);
    expect(c.cobrar.filas.find(x => x.folio === 2)!.alerta).toBe('');
  });
  it('totales, vencido y tramos', () => {
    expect(c.cobrar.total).toBe(119000 * 3 - 20000);
    expect(c.cobrar.vencido).toBe(119000);
    expect(c.cobrar.porTramo['31 a 60 días']).toBe(119000);
    expect(porContraparte(c.cobrar.filas)[0]).toMatchObject({ n: 4, vencido: 119000 });
    expect(carteraCSV(c)).toContain('POR PAGAR');
  });
});

describe('Ley 21.131: recepción, registro y mora', () => {
  it('el vencimiento se cuenta desde la recepción de la factura', () => {
    const c = cartera([doc({ folio: 8, fechaEmision: '2026-10-01', fechaRecepcion: '2026-10-11', plazoDias: 30 })], HOY);
    expect(c.cobrar.filas[0]).toMatchObject({ recepcion: '2026-10-11', vence: '2026-11-10', diasAtraso: 31 });
  });
  it('un plazo sobre 30 días avisa el acuerdo por escrito y el registro del Ministerio de Economía', () => {
    const c = cartera([doc({ folio: 9, fechaEmision: '2026-12-10', plazoDias: 45 })], HOY);
    expect(c.cobrar.filas[0].alerta).toMatch(/registro del Ministerio de Economía/);
    expect(c.cobrar.filas[0].alerta).toMatch(/rige el plazo de 30 días/);
  });
  it('en mora suma la comisión del 1% y, con tasa, el interés por días de atraso (base 360)', () => {
    const docs = [doc({ folio: 1, fechaEmision: '2026-10-01', plazoDias: 30 }), doc({ folio: 2, fechaEmision: '2026-12-01', plazoDias: 30 })];
    const sin = cartera(docs, HOY);
    expect(sin.cobrar.filas.find(f => f.folio === 1)).toMatchObject({ comision: 1190, interes: null });
    expect(sin.cobrar.filas.find(f => f.folio === 2)).toMatchObject({ comision: 0 });
    expect(sin.cobrar.comision).toBe(1190);
    const con = cartera(docs, HOY, { tasaAnual: 36 });
    expect(con.cobrar.filas.find(f => f.folio === 1)!.interes).toBe(Math.round(119000 * 0.36 * 41 / 360));
    expect(con.cobrar.interes).toBe(Math.round(119000 * 0.36 * 41 / 360));
    expect(carteraCSV(con)).toContain('Comisión 1%');
  });
});
