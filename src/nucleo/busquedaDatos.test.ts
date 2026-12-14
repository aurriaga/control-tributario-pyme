// Buscador de Riffo Junior en los datos de la empresa, con datos ficticios.
import { describe, it, expect } from 'vitest';
import type { Documento } from './rcv';
import type { Movimiento } from './cartola';
import type { F29 } from './f29';
import { nuevaBoleta } from './boletas';
import { aBandeja } from './bandeja';
import { entenderFrase, buscarEnDatos, periodoDe, type DatosBusqueda } from './busquedaDatos';
import { texto } from './sugerir';

const EMP = '77.777.777-7', HOY = '2026-12-14';     // lunes
const doc = (x: Partial<Documento>): Documento => ({
  libro: 'COMPRA', clave: `${x.rutContraparte ?? '22.222.222-2'}|${x.tipoDoc ?? 33}|${x.folio ?? 1}`, empresa: EMP, tipoDoc: 33, folio: 1, fechaEmision: '2026-03-10', fechaRecepcion: '', rutContraparte: '22.222.222-2',
  razonSocial: 'FERRETERIA LOS AROMOS SPA', exento: 0, neto: 180000, iva: 34200, ivaNoRecuperable: 0, otrosImpuestos: 0, total: 214200, plazoDias: 30,
  estado: 'POR PAGAR', origen: 'prueba', observacion: '', periodoRCV: '2026-03', ...x,
});
const mov = (x: Partial<Movimiento>): Movimiento => ({ clave: x.clave ?? Math.random().toString(), cuenta: '0-000-1', banco: 'Banco Ficticio', fecha: '2026-12-10', descripcion: 'MOV',
  documento: '', cargo: 0, abono: 0, saldo: null, archivo: 'c.xlsx', estado: 'pendiente', ...x });
const f29 = (periodo: string, total: number): F29 => ({ periodo, folio: `9${periodo.replace('-', '')}`, rut: EMP, fechaPresentacion: '', tipo: 'Primitiva', codigos: { '91': total }, archivo: 'f.pdf' });

const datos: DatosBusqueda = {
  empresa: { rut: EMP },
  docs: [
    doc({ folio: 1234 }),                                                                   // marzo, por pagar, vencida
    doc({ folio: 1300, fechaEmision: '2026-11-20', total: 59500, neto: 50000, iva: 9500, categoria: 'Combustibles' }),
    doc({ folio: 88, rutContraparte: '33.333.333-3', razonSocial: 'COPEC FICTICIA', fechaEmision: '2026-12-01', total: 119000, categoria: 'Combustibles', estado: 'PAGADA', fechaPago: '2026-12-05' }),
    doc({ libro: 'VENTA', folio: 501, rutContraparte: '11.111.111-1', razonSocial: 'COMERCIAL EL ROBLE LTDA', fechaEmision: '2026-11-17', total: 999600, estado: 'POR COBRAR' }),   // vence el 17-12
    doc({ libro: 'VENTA', folio: 502, rutContraparte: '11.111.111-1', razonSocial: 'COMERCIAL EL ROBLE LTDA', fechaEmision: '2026-12-01', total: 476000, estado: 'COBRADA', fechaPago: '2026-12-09' }),
    doc({ folio: 9, empresa: '99.999.999-9', razonSocial: 'OTRA EMPRESA' }),                // de otra empresa: no aparece
  ],
  movs: [
    mov({ fecha: '2026-12-03', descripcion: 'TRANSF A FERRETERIA LOS AROMOS 22222222-2', cargo: 650000, estado: 'clasificado', categoria: 'Proveedores' }),
    mov({ fecha: '2026-12-05', descripcion: 'PAGO COPEC', cargo: 119000, estado: 'conciliado', docs: ['33.333.333-3|33|88'] }),
    mov({ fecha: '2026-12-09', descripcion: 'DEPOSITO COMERCIAL EL ROBLE', abono: 476000, estado: 'conciliado' }),
    mov({ fecha: '2026-12-12', descripcion: 'COMISION MANTENCION', cargo: 8900 }),
    mov({ fecha: '2026-11-15', descripcion: 'CARGO SIN GLOSA', cargo: 45000 }),
  ],
  boletas: [
    { ...nuevaBoleta({ fecha: '2026-12-11', total: 25000, comercio: 'SERVICENTRO FICTICIO', medioPago: 'Débito' }), categoria: 'Combustibles' },
    nuevaBoleta({ fecha: '2026-12-13', total: 5990, comercio: 'LIBRERIA FICTICIA', medioPago: 'Efectivo' }),
  ],
  f29s: [f29('2026-10', 310000), f29('2026-11', 284500)],
  bandeja: aBandeja({ archivo: 'foto.jpg', boletas: [nuevaBoleta({ fecha: '2026-12-14', total: 12990, comercio: 'FARMACIA FICTICIA', medioPago: 'Débito' })] },
    { claves: new Set(), boletas: new Set(), bandeja: [] }, HOY),
};
const q = (p: string) => buscarEnDatos(p, datos, HOY);

describe('entender la frase', () => {
  it('saca clase, sentido, monto y período', () => {
    const f = entenderFrase('pagos sobre 500 lucas este mes', HOY);
    expect(f.clases).toEqual(['mov']);
    expect(f.sentido).toBe('cargo');
    expect(f.min).toBe(500000);
    expect([f.desde, f.hasta]).toEqual(['2026-12-01', '2026-12-31']);
    expect(f.palabras).toEqual([]);
  });
  it('separa nombres, folio, RUT y rangos', () => {
    expect(entenderFrase('facturas de los aromos de marzo', HOY)).toMatchObject({ clases: ['doc'], palabras: ['aromos'], desde: '2026-03-01', hasta: '2026-03-31' });
    expect(entenderFrase('folio 1234', HOY).folio).toBe(1234);
    expect(entenderFrase('22.222.222-2', HOY).rut).toBe('222222222');
    expect(entenderFrase('boletas entre 5 mil y 30 lucas', HOY)).toMatchObject({ clases: ['boleta'], min: 5000, max: 30000 });
    const v = entenderFrase('ventas de noviembre 2026', HOY);
    expect(v).toMatchObject({ libro: 'VENTA', desde: '2026-11-01' });
    expect(v.exacto).toBeUndefined();                     // el año no es un monto
  });
  it('entiende los períodos', () => {
    const p = (s: string) => periodoDe(texto(s), s, HOY);
    expect(p('esta semana')).toMatchObject({ desde: '2026-12-14', hasta: '2026-12-20' });
    expect(p('la semana pasada')).toMatchObject({ desde: '2026-12-07', hasta: '2026-12-13' });
    expect(p('ayer')).toMatchObject({ desde: '2026-12-13', hasta: '2026-12-13' });
    expect(p('los ultimos 30 dias')).toMatchObject({ desde: '2026-11-15', hasta: HOY });
    expect(p('el mes pasado')).toMatchObject({ desde: '2026-11-01', hasta: '2026-11-30' });
    expect(p('el 05/12')).toMatchObject({ desde: '2026-12-05', hasta: '2026-12-05' });
    expect(periodoDe(texto('en diciembre'), 'en diciembre', '2027-03-02')).toMatchObject({ desde: '2026-12-01' });   // el diciembre que ya pasó
  });
});

describe('buscar en los datos', () => {
  it('busca por nombre en facturas y banco', () => {
    const r = q('Los Aromos')!;
    expect(r.texto).toMatch(/^Encontré 3 resultados con "aromos": 2 documentos, 1 movimiento del banco\./);
    expect(r.texto).not.toMatch(/OTRA EMPRESA/);
    expect(r.acciones.map(a => a.tipo === 'ir' && a.vista)).toEqual(['documentos', 'banco']);
  });
  it('combina nombre, clase y mes', () => {
    const r = q('facturas de los aromos de marzo')!;
    expect(r.texto).toMatch(/^Encontré 1 documento con "aromos" en marzo de 2026 por \$214\.200\./);
    expect(r.texto).toMatch(/Factura N° 1234 · FERRETERIA LOS AROMOS SPA · \$214\.200 · vencida hace/);
  });
  it('filtra pagos del banco por monto y período', () => {
    const r = q('pagos sobre 500 lucas este mes')!;
    expect(r.texto).toMatch(/^Encontré 1 cargo del banco desde \$500\.000 este mes por \$650\.000\./);
  });
  it('dice qué vence esta semana', () => {
    const r = q('¿Qué vence esta semana?')!;
    expect(r.texto).toMatch(/^Encontré 2 documentos que vencen esta semana por \$1\.059\.100\.\nPor cobrar o de venta: \$999\.600\. Por pagar o de compra: \$59\.500\./);
    expect(r.texto).toMatch(/vence el 17-12-2026/);
    expect(r.acciones[0]).toMatchObject({ vista: 'cartera' });
  });
  it('lista lo vencido y recuerda la Ley 21.131 solo si hay ventas', () => {
    const r = q('facturas vencidas')!;
    expect(r.texto).toMatch(/^Encontré 1 documento con el plazo vencido por \$214\.200\./);
    expect(r.texto).not.toMatch(/21\.131/);
  });
  it('busca por RUT, folio y monto exacto', () => {
    expect(q('11.111.111-1')!.texto).toMatch(/^Encontré 2 documentos de ese RUT por \$1\.475\.600\./);
    expect(q('folio 1300')!.texto).toMatch(/Factura N° 1300/);
    expect(q('busca 214.200')!.texto).toMatch(/Factura N° 1234/);
  });
  it('suma los gastos de una categoría en facturas y boletas', () => {
    const r = q('¿cuánto gasté en combustible?')!;
    expect(r.texto).toMatch(/^Encontré 3 gastos con "combustible": 2 documentos, 1 boleta\./);
  });
  it('junta lo que falta clasificar: banco, boletas y lo subido', () => {
    const r = q('movimientos sin clasificar de noviembre')!;
    expect(r.texto).toMatch(/^Encontré 1 movimiento del banco sin clasificar en noviembre de 2026 por \$45\.000\./);
    expect(r.acciones[0]).toMatchObject({ vista: 'clasificar' });
    const todo = q('¿qué hay sin clasificar?')!;
    expect(todo.texto).toMatch(/^Encontré 4 resultados sin clasificar: 1 boleta, 2 movimientos del banco, 1 documento subido\./);
  });
  it('encuentra los F29 solo cuando se piden', () => {
    expect(q('f29 de noviembre')!.texto).toMatch(/F29 de noviembre de 2026 .* \$284\.500/);
    expect(q('Los Aromos')!.texto).not.toMatch(/F29/);
  });
  it('dice cuando no encuentra y por qué', () => {
    const r = q('busca xyzcorp')!;
    expect(r.texto).toMatch(/^No encontré resultados con "xyzcorp"\./);
    expect(r.texto).toMatch(/no aparece en tus datos/);
  });
  it('deja pasar lo que no es una búsqueda', () => {
    for (const p of ['¿qué es una factura?', '¿cuánto vendí este año?', '¿cuánto le debo a los aromos?', '¿cuándo vence la 29?', 'cómo cargo la cartola', 'respaldo', 'hola'])
      expect(q(p), p).toBeNull();
    // junto a un monto, "compré…" es una operación para el asiento
    expect(buscarEnDatos('compré un notebook en 800.000', datos, HOY, { soloFuerte: true })).toBeNull();
    expect(buscarEnDatos('compras sobre 100 lucas de marzo', datos, HOY, { soloFuerte: true })!.texto).toMatch(/^Encontré 1 documento de compra/);
  });
});
