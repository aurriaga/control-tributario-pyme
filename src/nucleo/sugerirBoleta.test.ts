// Riffo Junior sugiere la categoría de las boletas leídas de una foto (datos ficticios).
import { describe, it, expect } from 'vitest';
import { leerBoleta, nuevaBoleta } from './boletas';
import { sugerirBoleta, sugerirBandeja, esSegura } from './sugerirBoleta';
import { aBandeja, editarBoleta } from './bandeja';

const previa = (comercio: string, rutEmisor: string, categoria: string) =>
  nuevaBoleta({ fecha: '2026-11-01', total: 5000, comercio, rutEmisor, categoria, numero: String(Math.random()).slice(2, 8) });
const ya = { claves: new Set<string>(), boletas: new Set<string>(), bandeja: [] };

describe('sugerir la categoría de una boleta', () => {
  it('usa primero lo que ya decidiste para el mismo RUT', () => {
    const previas = [previa('MINIMARKET FICTICIO', '77.777.777-7', 'Gastos generales'), previa('MINIMARKET FICTICIO', '77.777.777-7', 'Gastos generales')];
    const p = sugerirBoleta(nuevaBoleta({ fecha: '2026-12-01', total: 3000, comercio: 'OTRO NOMBRE', rutEmisor: '77777777-7' }), previas)!;
    expect(p).toMatchObject({ categoria: 'Gastos generales', fuerza: 'alta' });
    expect(p.motivo).toContain('2 boletas de este RUT');
  });

  it('si el RUT no da una respuesta clara, sigue con el nombre del comercio', () => {
    const previas = [previa('A', '78.000.002-3', 'Arriendos'), previa('B', '78.000.002-3', 'Publicidad')];
    const p = sugerirBoleta(nuevaBoleta({ fecha: '2026-12-01', total: 3000, comercio: 'ESTACION DE SERVICIO COPEC', rutEmisor: '78.000.002-3' }), previas)!;
    expect(p).toMatchObject({ categoria: 'Combustibles y lubricantes', fuerza: 'alta' });
  });

  it('por los productos, con fuerza media', () => {
    const b = leerBoleta('LOCAL DE PRUEBA\nBOLETA ELECTRONICA\n05/12/2026\nResma carta 2 $ 9.980\nLapiz pasta $ 500\nTOTAL $ 10.480', 'foto.jpg').boleta!;
    expect(b.detalle).toContain('Resma carta');
    expect(b.detalle).not.toMatch(/TOTAL/i);
    expect(sugerirBoleta(b, [])).toMatchObject({ categoria: 'Gastos generales', fuerza: 'media' });
  });

  it('sin pistas no inventa', () => {
    expect(sugerirBoleta(nuevaBoleta({ fecha: '2026-12-01', total: 3000, comercio: 'XYZ' }), [])).toBeNull();
  });

  it('las anuladas o por revisar no enseñan', () => {
    const anulada = { ...previa('MINIMARKET FICTICIO', '77.777.777-7', 'Arriendos'), estado: 'ANULADA' as const };
    expect(sugerirBoleta(nuevaBoleta({ fecha: '2026-12-01', total: 1, comercio: 'XYZ', rutEmisor: '77.777.777-7' }), [anulada, previa('X', '77.777.777-7', 'Por revisar')])).toBeNull();
  });
});

describe('en la bandeja', () => {
  const leida = leerBoleta('SERVICENTRO DE PRUEBA\nRUT 77.777.777-7\nBOLETA ELECTRONICA N° 1234\n05/12/2026\nTOTAL $ 25.000\nDEBITO', 'foto.jpg').boleta!;

  it('llega con la categoría puesta y es segura de confirmar', () => {
    const [x] = sugerirBandeja(aBandeja({ archivo: 'foto.jpg', boletas: [leida] }, ya, '2026-12-05'), []);
    expect(x.boleta!.categoria).toBe('Combustibles y lubricantes');
    expect(x.sugerida?.fuerza).toBe('alta');
    expect(esSegura(x)).toBe(true);
  });

  it('no toca la categoría que ya traía, y si la cambias se borra la sugerencia', () => {
    const [x] = sugerirBandeja(aBandeja({ archivo: 'foto.jpg', boletas: [leida] }, ya, '2026-12-05'), []);
    const cambiada = editarBoleta(x, { categoria: 'Vehículos y mantención' });
    expect(cambiada.sugerida).toBeUndefined();
    expect(sugerirBandeja([cambiada], [])[0].boleta!.categoria).toBe('Vehículos y mantención');
    expect(esSegura(cambiada)).toBe(true);
  });

  it('no son seguras: las de fuerza media, las repetidas ni las sin línea TOTAL', () => {
    const media = sugerirBandeja(aBandeja({ archivo: 'f', boletas: [leerBoleta('LOCAL DE PRUEBA\n05/12/2026\nPeaje ruta $ 1.200\nTOTAL $ 1.200', 'f').boleta!] }, ya, '2026-12-05'), [])[0];
    expect(media.sugerida?.fuerza).toBe('media');
    expect(esSegura(media)).toBe(false);
    const repetida = sugerirBandeja(aBandeja({ archivo: 'f', boletas: [leida] }, { ...ya, boletas: new Set([leida.id]) }, '2026-12-05'), [])[0];
    expect(esSegura(repetida)).toBe(false);
    const sinTotal = sugerirBandeja(aBandeja({ archivo: 'f', boletas: [leerBoleta('COPEC DE PRUEBA\n05/12/2026\nBencina $ 20.000', 'f').boleta!] }, ya, '2026-12-05'), [])[0];
    expect(esSegura(sinTotal)).toBe(false);
  });
});
