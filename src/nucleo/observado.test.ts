import { describe, expect, it } from 'vitest';
import { anioObservado, fechaEnPalabras, finDeMes, mesObservado, rangoEnPalabras, ultimaFecha } from './observado';

describe('período observado', () => {
  it('dice fechas y rangos en palabras', () => {
    expect(fechaEnPalabras('2026-12-14')).toBe('14 de diciembre de 2026');
    expect(rangoEnPalabras('2026-12-14', '2026-12-14')).toBe('14 de diciembre de 2026');
    expect(rangoEnPalabras('2026-12-01', '2026-12-14')).toBe('del 1 al 14 de diciembre de 2026');
    expect(rangoEnPalabras('2026-11-28', '2026-12-04')).toBe('del 28 de noviembre al 4 de diciembre de 2026');
    expect(rangoEnPalabras('2026-12-28', '2027-01-03')).toBe('del 28 de diciembre de 2026 al 3 de enero de 2027');
  });

  it('sabe el último día de cada mes, también en febrero bisiesto', () => {
    expect(finDeMes('2026-11')).toBe('2026-11-30');
    expect(finDeMes('2026-02')).toBe('2026-02-28');
    expect(finDeMes('2028-02')).toBe('2028-02-29');
  });

  it('un mes cerrado se ve completo y el mes en curso llega hasta hoy', () => {
    expect(mesObservado('2026-11', '2026-12-14')).toMatchObject({ desde: '2026-11-01', hasta: '2026-11-30', enCurso: false, texto: 'del 1 al 30 de noviembre de 2026' });
    expect(mesObservado('2026-12', '2026-12-14')).toMatchObject({ hasta: '2026-12-14', enCurso: true, texto: 'del 1 al 14 de diciembre de 2026, mes en curso' });
    expect(mesObservado('2026-12', '2026-12-31').enCurso).toBe(false);
  });

  it('el año en curso llega hasta hoy y uno pasado se ve completo', () => {
    expect(anioObservado(2026, '2026-12-14').texto).toBe('del 1 de enero al 14 de diciembre de 2026, año en curso');
    expect(anioObservado(2025, '2026-12-14').texto).toBe('del 1 de enero al 31 de diciembre de 2025');
  });

  it('la última fecha cargada ignora vacías, mal escritas y futuras', () => {
    expect(ultimaFecha(['2026-12-10', '', undefined, '10-12-2026', '2026-12-12', '2027-01-05'], '2026-12-14')).toBe('2026-12-12');
    expect(ultimaFecha([], '2026-12-14')).toBeNull();
  });
});
