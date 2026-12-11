// Facturas sueltas, gastos con boleta y F22 (pasos 3, 4 y 5 del plan), con datos ficticios.
import { describe, it, expect } from 'vitest';
import { leerXmlDTE, dteADocumentos, leerFacturaTexto, documentoFactura, revisarFactura } from './dte';
import { leerBoleta, nuevaBoleta, observacionesBoleta, agregarBoletas, resumenBoletas, medioEnTexto } from './boletas';
import { leerF22, compararPPM, f22PorAnio } from './f22';
import type { F29 } from './f29';
import { clasificar } from './clasificar';

const empresas = [{ rut: '77.777.777-7', razonSocial: 'EMPRESA DE PRUEBA SPA' }];
const xml = (emisor: string, receptor: string, tipo = 33, folio = 123) => `<?xml version="1.0" encoding="ISO-8859-1"?>
<EnvioDTE><SetDTE><DTE version="1.0"><Documento ID="F${folio}T${tipo}"><Encabezado>
<IdDoc><TipoDTE>${tipo}</TipoDTE><Folio>${folio}</Folio><FchEmis>2026-11-05</FchEmis><FchVenc>2026-12-05</FchVenc></IdDoc>
<Emisor><RUTEmisor>${emisor}</RUTEmisor><RznSoc>FERRETERIA FICTICIA &amp; CIA LTDA</RznSoc></Emisor>
<Receptor><RUTRecep>${receptor}</RUTRecep><RznSocRecep>EMPRESA DE PRUEBA SPA</RznSocRecep></Receptor>
<Totales><MntNeto>100000</MntNeto><MntExe>0</MntExe><IVA>19000</IVA><MntTotal>119000</MntTotal></Totales>
</Encabezado></Documento></DTE></SetDTE></EnvioDTE>`;

describe('XML del SII', () => {
  it('una factura recibida queda como compra, con la clave del RCV y el plazo del vencimiento', () => {
    const dtes = leerXmlDTE(xml('22222222-2', '77777777-7'));
    expect(dtes).toHaveLength(1);
    expect(dtes[0]).toMatchObject({ tipoDoc: 33, folio: 123, rutEmisor: '22.222.222-2', razonEmisor: 'FERRETERIA FICTICIA & CIA LTDA', total: 119000 });
    const r = dteADocumentos(dtes, empresas, 'f.xml');
    expect(r.documentos[0]).toMatchObject({ libro: 'COMPRA', clave: '22.222.222-2|33|123', empresa: '77.777.777-7', estado: 'POR PAGAR', plazoDias: 30, periodoRCV: '2026-11' });
    expect(r.avisos).toEqual([]);
  });
  it('una factura emitida queda como venta; una de otra empresa no se carga', () => {
    expect(dteADocumentos(leerXmlDTE(xml('77777777-7', '11111111-1')), empresas, 'f.xml').documentos[0]).toMatchObject({ libro: 'VENTA', clave: '77.777.777-7|33|123', rutContraparte: '11.111.111-1' });
    expect(dteADocumentos(leerXmlDTE(xml('22222222-2', '11111111-1')), empresas, 'f.xml')).toMatchObject({ documentos: [], ajenos: 1 });
  });
});

describe('factura en PDF y a mano', () => {
  it('lee el texto de una factura recibida', () => {
    const t = `FERRETERIA FICTICIA LTDA\nVenta de materiales\nR.U.T.: 22.222.222-2\nFACTURA ELECTRONICA\nNº 4567\nS.I.I. - SANTIAGO\nFecha Emision: 5 de Noviembre del 2026\nSEÑOR(ES): EMPRESA DE PRUEBA SPA\nR.U.T.: 77.777.777-7\nMONTO NETO $ 100.000\nI.V.A. 19% $ 19.000\nTOTAL $ 119.000`;
    const r = leerFacturaTexto(t, empresas);
    expect(r.faltan).toEqual([]);
    expect(r.campos).toMatchObject({ libro: 'COMPRA', tipoDoc: 33, folio: 4567, fechaEmision: '2026-11-05', rutContraparte: '22.222.222-2', razonSocial: 'FERRETERIA FICTICIA LTDA', neto: 100000, iva: 19000, total: 119000 });
  });
  it('a mano calcula el IVA y el total, y revisa los datos', () => {
    const c = { libro: 'COMPRA' as const, tipoDoc: 33, folio: 9, fechaEmision: '2026-11-10', rutContraparte: '222222222', razonSocial: 'Proveedor', exento: 0, neto: 50000 };
    expect(revisarFactura(c)).toEqual([]);
    expect(documentoFactura(c, '77.777.777-7', 'Manual')).toMatchObject({ iva: 9500, total: 59500, rutContraparte: '22.222.222-2', clave: '22.222.222-2|33|9', razonSocial: 'PROVEEDOR' });
    expect(revisarFactura({ ...c, rutContraparte: '22222222-3', iva: 1000 })).toHaveLength(2);
  });
});

describe('gastos con boleta', () => {
  it('lee la foto de una boleta (texto reconocido)', () => {
    const t = `COMERCIAL FICTICIA SPA\nR.U.T.: 22.222.222-2\nBOLETA ELECTRONICA N° 0012345\nFecha: 03/11/2026 12:41\nCAFE 2.500\nSUBTOTAL 5.990\nTOTAL $ 5.990\nPAGO REDCOMPRA DEBITO`;
    const r = leerBoleta(t, 'foto.jpg');
    expect(r.faltan).toEqual([]);
    expect(r.boleta).toMatchObject({ tipo: 'Boleta', numero: '0012345', comercio: 'COMERCIAL FICTICIA SPA', rutEmisor: '22.222.222-2', fecha: '2026-11-03', total: 5990, medioPago: 'Débito' });
  });
  it('medio de pago, observaciones, sin repetir y resumen por categoría', () => {
    expect(medioEnTexto('Pago con VISA 3 cuotas')).toBe('Crédito');
    expect(medioEnTexto('EFECTIVO 10.000 VUELTO 4.010')).toBe('Efectivo');
    const b = nuevaBoleta({ fecha: '2026-11-03', total: 5990, comercio: 'X', medioPago: 'Efectivo' });
    expect(observacionesBoleta(b, '2026-12-11')).toEqual(['Falta la categoría del gasto.']);
    const r = agregarBoletas([b], [b, nuevaBoleta({ fecha: '2026-11-04', total: 1000, categoria: 'Insumos y herramientas', medioPago: 'Débito' })]);
    expect(r.agregadas).toBe(1);
    expect(resumenBoletas(r.boletas, '2026-11')).toMatchObject({ n: 2, total: 6990 });
  });
});

describe('F22', () => {
  const texto = `FORMULARIO 22\nAÑO TRIBUTARIO 2026\n[03] 77.777.777-7\n[07] 987654321\n  18   Ingresos brutos percibidos o devengados        120.000.000\n  36   Pagos provisionales mensuales (PPM)        1.200.000\n  305  Resultado liquidación anual        -150.000\nPresentado 28/04/2026`;
  const f = leerF22(texto, 'F22.pdf')!;
  it('lee año tributario, folio, RUT y las líneas con su glosa', () => {
    expect(f).toMatchObject({ anioTributario: '2026', folio: '987654321', rut: '77.777.777-7', fechaPresentacion: '28/04/2026' });
    expect(f.codigos).toEqual({ '18': 120000000, '36': 1200000, '305': -150000 });
    expect(f.lineas[1].glosa).toBe('Pagos provisionales mensuales (PPM)');
  });
  it('compara los PPM de los F29 del año comercial con la línea de PPM del F22', () => {
    const f29 = (p: string, ppm: number): F29 => ({ periodo: p, folio: p, rut: '', fechaPresentacion: '20/01/2026', tipo: '', codigos: { '062': ppm }, archivo: '' });
    const c = compararPPM(f, [f29('2025-01', 100000), f29('2025-02', 100000), f29('2026-01', 999)]);
    expect(c).toMatchObject({ anioComercial: '2025', meses: 2, ppmF29: 200000, diferencia: 1000000 });
    expect(f22PorAnio([f, { ...f, fechaPresentacion: '10/05/2026', tipo: 'Rectificatoria' }])[0].tipo).toBe('Rectificatoria');
  });
});

describe('reconocimiento de facturas y boletas', () => {
  const contenido = (texto: string, formato: 'texto' | 'pdf' | 'imagen' = 'texto', ocr = false) => ({ formato, texto, hojas: [], ocr });
  it('el XML del SII se reconoce como factura sin fijar la empresa (puede ser compra o venta)', () => {
    const c = clasificar('dte.xml', contenido(xml('22222222-2', '77777777-7')));
    expect(c).toMatchObject({ tipo: 'FACTURA', confianza: 'alta', rutEmpresa: '' });
    expect(clasificar('b.xml', contenido(xml('22222222-2', '77777777-7', 39))).tipo).toBe('BOLETA');
  });
  it('la foto de una boleta se reconoce como boleta', () => {
    expect(clasificar('foto.jpg', contenido('SUPERMERCADO\nBOLETA\nTOTAL 12.990', 'imagen', true)).tipo).toBe('BOLETA');
  });
});

describe('correcciones de la auditoría', () => {
  it('la factura de compra (46) emitida por la empresa es una compra, y la recibida es una venta', () => {
    const emitida = dteADocumentos(leerXmlDTE(xml('77777777-7', '22222222-2', 46, 55)), empresas, 'fc.xml').documentos[0];
    expect(emitida).toMatchObject({ libro: 'COMPRA', tipoDoc: 46, rutContraparte: '22.222.222-2', estado: 'POR PAGAR' });
    const recibida = dteADocumentos(leerXmlDTE(xml('22222222-2', '77777777-7', 46, 56)), empresas, 'fc.xml').documentos[0];
    expect(recibida).toMatchObject({ libro: 'VENTA', tipoDoc: 46, rutContraparte: '22.222.222-2', estado: 'POR COBRAR' });
  });
  it('el PPM del F22 se busca primero en el código 36, aunque otra línea hable antes de PPM', () => {
    const t = `AÑO TRIBUTARIO 2026\n  30   Crédito por PPM de utilidades absorbidas        50.000\n  36   Pagos provisionales mensuales (PPM)        1.200.000\nPresentado 28/04/2026`;
    expect(compararPPM(leerF22(t, 'F22.pdf')!, []).linea).toMatchObject({ codigo: '36', valor: 1200000 });
  });
  it('la boleta leída avisa si el total no salió de la línea TOTAL o si el papel dice factura', () => {
    const sinTotal = leerBoleta('MINIMARKET FICTICIO\nBOLETA ELECTRONICA\n05/11/2026\nPan $ 2.500\nLeche $ 1.200', 'foto.jpg').boleta!;
    expect(sinTotal.total).toBe(2500);
    expect(sinTotal.observacion).toMatch(/No se encontró la línea TOTAL/);
    const factura = leerBoleta('FERRETERIA FICTICIA\nFACTURA ELECTRONICA\n05/11/2026\nTOTAL $ 11.900', 'foto.jpg').boleta!;
    expect(factura.observacion).toMatch(/dice "factura"/);
    const normal = leerBoleta('MINIMARKET FICTICIO\nBOLETA ELECTRONICA\n05/11/2026\nTOTAL $ 3.700', 'foto.jpg').boleta!;
    expect(normal.observacion).toBe('Leída de la imagen: revisa las cifras.');
  });
});
