// Conciliación bancaria libro contra banco (paso 1 del plan), con datos ficticios.
import { describe, it, expect } from 'vitest';
import type { Documento } from './rcv';
import type { Movimiento } from './cartola';
import type { F29 } from './f29';
import { nuevaBoleta } from './boletas';
import { partidasLibro, conciliar, asociarBoletas, conciliacionCSV } from './conciliacion';
import { generarAsientos, configInicial } from './contabilidad';

const EMP = '77.777.777-7';
const doc = (x: Partial<Documento>): Documento => ({
  libro: 'VENTA', clave: `${EMP}|33|${x.folio ?? 1}`, empresa: EMP, tipoDoc: 33, folio: 1, fechaEmision: '2026-07-01', fechaRecepcion: '', rutContraparte: '11.111.111-1',
  razonSocial: 'CLIENTE FICTICIO', exento: 0, neto: 100000, iva: 19000, ivaNoRecuperable: 0, otrosImpuestos: 0, total: 119000, plazoDias: 30,
  estado: 'POR COBRAR', origen: 'prueba', observacion: '', periodoRCV: '2026-07', ...x,
});
const mov = (x: Partial<Movimiento>): Movimiento => ({ clave: x.clave ?? Math.random().toString(), cuenta: '0-000-1', banco: 'Prueba', fecha: '2026-07-10', descripcion: 'MOV',
  documento: '', cargo: 0, abono: 0, saldo: null, archivo: 'c.csv', estado: 'pendiente', ...x });

describe('partidas del libro', () => {
  it('toma las facturas cobradas o pagadas por su fecha de pago, el F29 pagado y las boletas no pagadas en efectivo', () => {
    const docs = [
      doc({ folio: 1, estado: 'COBRADA', fechaPago: '2026-07-05' }),
      doc({ folio: 2, libro: 'COMPRA', clave: '22.222.222-2|33|2', estado: 'PAGADA', fechaPago: '2026-07-06', total: 50000 }),
      doc({ folio: 3, libro: 'COMPRA', clave: '22.222.222-2|61|3', tipoDoc: 61, estado: 'PAGADA', fechaPago: '2026-07-07', total: 10000 }),
      doc({ folio: 4 }),   // por cobrar: no está en el libro de banco
      doc({ folio: 5, estado: 'COBRADA', fechaPago: '2026-07-08', observacion: 'COBRO CONSOLIDADO julio' }),
    ];
    const f29: F29 = { periodo: '2026-06', folio: '123', rut: EMP, fechaPresentacion: '20/07/2026', tipo: 'Primitiva', codigos: { '91': 30000 }, archivo: '' };
    const bol = [nuevaBoleta({ fecha: '2026-07-09', total: 5990, medioPago: 'Débito', comercio: 'FERRETERÍA' }), nuevaBoleta({ fecha: '2026-07-09', total: 2000, medioPago: 'Efectivo' })];
    const p = partidasLibro(docs, [f29], bol, [{ id: 'm1', fecha: '2026-07-15', glosa: 'Cheque girado', monto: -7000 }]);
    expect(p.map(x => [x.origen, x.monto])).toEqual([['Factura', 119000], ['Factura', -50000], ['Factura', 10000], ['F29', -30000], ['Boleta', -5990], ['Manual', -7000]]);
    expect(p.find(x => x.origen === 'F29')!.fecha).toBe('2026-07-20');
  });
});

describe('conciliar', () => {
  const docs = [
    doc({ folio: 10, estado: 'COBRADA', fechaPago: '2026-07-10' }),
    doc({ folio: 11, libro: 'COMPRA', clave: '22.222.222-2|33|11', estado: 'PAGADA', fechaPago: '2026-07-12', total: 238000 }),
    doc({ folio: 12, estado: 'COBRADA', fechaPago: '2026-07-30', total: 59500 }),   // cobrada el 30, no pasa por el banco en julio
  ];
  const movs = [
    mov({ clave: 'a', fecha: '2026-07-10', descripcion: 'TRANSF DE CLIENTE', abono: 119000, estado: 'conciliado', docs: [`${EMP}|33|10`], saldo: 1119000 }),
    mov({ clave: 'b', fecha: '2026-07-14', descripcion: 'PAGO PROVEEDOR', cargo: 238000, saldo: 881000 }),                       // calza por monto, 2 días
    mov({ clave: 'c', fecha: '2026-07-20', descripcion: 'COMISION MANTENCION', cargo: 5000, estado: 'clasificado', categoria: 'Comisiones y gastos bancarios', saldo: 876000 }),
    mov({ clave: 'd', fecha: '2026-07-22', descripcion: 'CARGO DESCONOCIDO', cargo: 12345, saldo: 863655 }),
    mov({ clave: 'e', fecha: '2026-07-25', descripcion: 'DEPOSITO', abono: 40000, saldo: 903655 }),
    mov({ clave: 'f', fecha: '2026-07-25', descripcion: 'DEPOSITO', abono: 40000, saldo: 943655 }),                                // igual al anterior
    mov({ clave: 'g', fecha: '2026-08-02', descripcion: 'TRANSF', abono: 59500, saldo: 1003155 }),                               // de agosto: fuera del período
  ];
  const c = conciliar(movs, partidasLibro(docs, []), { desde: '2026-07-01', hasta: '2026-07-31', tolerancia: 3 });
  const estado = (k: string) => c.filas.find(f => f.mov === k)?.estado;

  it('concilia por el vínculo con la factura y por monto dentro de la tolerancia', () => {
    expect(estado('a')).toBe('Conciliado');
    expect(estado('b')).toBe('Conciliado');
    expect(c.filas.find(f => f.mov === 'b')!.dias).toBe(2);
  });
  it('separa lo clasificado, lo no registrado, los duplicados y lo que está en tránsito', () => {
    expect(estado('c')).toBe('Clasificado');
    expect(estado('d')).toBe('Cargo no registrado');
    expect(estado('e')).toBe('Abono no registrado');
    expect(estado('f')).toBe('Posible duplicado');
    expect(estado('g')).toBeUndefined();
    const transito = c.filas.filter(f => f.estado === 'En tránsito');
    expect(transito.map(f => f.monto)).toEqual([59500]);
  });
  it('arma el saldo conciliado: cartola al cierre más los depósitos en tránsito', () => {
    expect(c.resumen.saldoCartola).toBe(943655);
    expect(c.resumen.transitoEntra).toBe(59500);
    expect(c.resumen.saldoConciliado).toBe(943655 + 59500);
    expect(c.resumen.noRegistradoCargos).toBe(12345);
    expect(c.resumen.conteo['Posible duplicado']).toBe(1);
  });
  it('no calza por monto fuera de la tolerancia de días', () => {
    const c0 = conciliar(movs, partidasLibro(docs, []), { desde: '2026-07-01', hasta: '2026-07-31', tolerancia: 1 });
    expect(c0.filas.find(f => f.mov === 'b')!.estado).toBe('Cargo no registrado');
    expect(c0.filas.filter(f => f.estado === 'En tránsito')).toHaveLength(2);
  });
  it('el informe CSV trae el resumen y una fila por partida', () => {
    const csv = conciliacionCSV(c, 'EMPRESA DE PRUEBA SPA');
    expect(csv).toContain('Saldo conciliado;1003155');
    expect(csv.split('\r\n').filter(l => l.startsWith('En tránsito'))).toHaveLength(1);
  });
});

describe('boletas en la conciliación', () => {
  it('una boleta pagada con débito calza con su cargo y se puede dejar asociada', () => {
    const b = nuevaBoleta({ fecha: '2026-07-09', total: 5990, medioPago: 'Débito', comercio: 'FERRETERÍA' });
    const movs = [mov({ clave: 'x', fecha: '2026-07-10', descripcion: 'COMPRA REDCOMPRA FERRETERIA', cargo: 5990 })];
    const c = conciliar(movs, partidasLibro([], [], [b]), { desde: '2026-07-01', hasta: '2026-07-31' });
    expect(c.filas[0]).toMatchObject({ estado: 'Conciliado', origen: 'Boleta', asociable: true });
    const r = asociarBoletas(c, movs, [b]);
    expect(r.n).toBe(1);
    expect(r.movs[0]).toMatchObject({ estado: 'conciliado', docs: [`BOL|${b.id}`] });
    expect(r.boletas[0].movimiento).toBe('x');
    // ya asociada: la próxima conciliación la encuentra por el vínculo
    const otra = conciliar(r.movs, partidasLibro([], [], r.boletas), { desde: '2026-07-01', hasta: '2026-07-31' }).filas[0];
    expect(otra.estado).toBe('Conciliado');
    expect(otra.asociable).toBeFalsy();
  });
});

describe('boletas en la contabilidad', () => {
  it('el gasto con débito queda en 1199 y su cargo asociado del banco lo salda; en efectivo sale de Caja', () => {
    const b = nuevaBoleta({ fecha: '2026-07-09', total: 5990, medioPago: 'Débito', comercio: 'FERRETERÍA', categoria: 'Insumos y herramientas' });
    const e = nuevaBoleta({ fecha: '2026-07-09', total: 2000, medioPago: 'Efectivo', comercio: 'KIOSCO' });
    const movs = [mov({ clave: 'x', fecha: '2026-07-10', descripcion: 'COMPRA REDCOMPRA', cargo: 5990, estado: 'conciliado', docs: [`BOL|${b.id}`] })];
    const r = generarAsientos({ empresa: EMP, docs: [], f29s: [], movs, libros: [], honorarios: [], boletas: [b, e] }, configInicial());
    const saldo = (cod: number) => r.asientos.flatMap(a => a.lineas).filter(l => l.codigo === cod).reduce((s, l) => s + l.monto, 0);
    expect(saldo(1199)).toBe(0);
    expect(saldo(1101)).toBe(-2000);
    expect(saldo(5990)).toBe(2000);      // la boleta sin categoría queda por revisar
    expect(r.asientos.filter(a => a.origen === 'Boletas')).toHaveLength(2);
  });
});

describe('correcciones de la auditoría', () => {
  it('una boleta pagada con tarjeta de crédito no entra al libro de la cuenta corriente', () => {
    const bol = [nuevaBoleta({ fecha: '2026-07-09', total: 15000, medioPago: 'Crédito', comercio: 'LIBRERÍA' }), nuevaBoleta({ fecha: '2026-07-09', total: 4000, medioPago: 'Transferencia', comercio: 'FLETE' })];
    expect(partidasLibro([], [], bol).map(x => x.monto)).toEqual([-4000]);
  });
  it('un F29 pagado atrasado se busca por el total con recargo (código 94)', () => {
    const f29: F29 = { periodo: '2026-06', folio: '9', rut: EMP, fechaPresentacion: '25/07/2026', tipo: 'Primitiva', codigos: { '91': 30000, '94': 31250 }, archivo: '' };
    const p = partidasLibro([], [f29]);
    expect(p[0]).toMatchObject({ origen: 'F29', monto: -31250 });
    expect(p[0].glosa).toMatch(/con recargo/);
  });
});
