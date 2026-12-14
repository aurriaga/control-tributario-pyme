// Estructura de los datos: que no choquen entre pestañas, entre empresas ni al recargar.
import { describe, it, expect } from 'vitest';
import { crearAlmacen, type Backend } from './persistencia';
import { migrarDatos, VERSION_DATOS, agregarEmpresa, datosDeEmpresa, importarRespaldo, claveDe, DATOS, type Almacen } from './almacen';
import { tomarPestana, type Candados } from './pestana';

function memoria(inicial: Record<string, string> = {}): Almacen & { m: Map<string, string> } {
  const m = new Map(Object.entries(inicial));
  return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: k => { m.delete(k); } };
}
const A = { rut: '77.777.777-7', razonSocial: 'EMPRESA DE PRUEBA SPA' }, B = { rut: '78.000.002-3', razonSocial: 'SEGUNDA PRUEBA LTDA' };

describe('versión de los datos', () => {
  it('pasa la tasa de mora antigua (una para todo el navegador) a cada empresa, una sola vez', () => {
    const ls = memoria({ 'ctp.tasaMora': '18,5' });
    agregarEmpresa(ls, A); agregarEmpresa(ls, B);
    ls.setItem(claveDe(B.rut, 'tasaMora'), JSON.stringify('12'));        // B ya tenía la suya
    expect(migrarDatos(ls)).toEqual([2]);
    expect(JSON.parse(ls.getItem(claveDe(A.rut, 'tasaMora'))!)).toBe('18,5');
    expect(JSON.parse(ls.getItem(claveDe(B.rut, 'tasaMora'))!)).toBe('12');
    expect(ls.getItem('ctp.tasaMora')).toBeNull();
    expect(ls.getItem('ctp.version')).toBe(String(VERSION_DATOS));
    expect(migrarDatos(ls)).toEqual([]);                                   // la segunda vez no hace nada
  });

  it('la tasa de mora va en el respaldo de cada empresa', () => {
    expect(DATOS).toContain('tasaMora');
    const ls = memoria(); agregarEmpresa(ls, A);
    ls.setItem(claveDe(A.rut, 'tasaMora'), JSON.stringify('20'));
    const datos = datosDeEmpresa(ls, A);
    expect(datos['ctp.tasaMora']).toBe('20');
    const otro = memoria();
    importarRespaldo(otro, { app: 'x', version: 1, creado: '', empresa: A, datos } as never);
    expect(JSON.parse(otro.getItem(claveDe(A.rut, 'tasaMora'))!)).toBe('20');
  });
});

describe('guardar antes de recargar', () => {
  it('espera a que terminen las escrituras pendientes', async () => {
    let soltar: () => void = () => {};
    const m = new Map<string, string>();
    const lento: Backend = {
      cargar: async () => [], borrar: async () => {},
      guardar: (k, v) => new Promise(ok => { soltar = () => { m.set(k, v); ok(); }; }),
    };
    const a = await crearAlmacen(lento, null, () => {});
    a.setItem('ctp.activa', B.rut);
    let listo = false;
    const p = a.esperar().then(() => { listo = true; });
    await new Promise(r => setTimeout(r, 5));
    expect(listo).toBe(false);                 // todavía no se guarda en el navegador
    soltar(); await p;
    expect(listo).toBe(true);
    expect(m.get('ctp.activa')).toBe(B.rut);
  });
});

describe('una pestaña a la vez', () => {
  // Candado falso que imita navigator.locks: ifAvailable devuelve null si está tomado; steal se lo quita al otro.
  function candados() {
    let duenio: { soltar: (e: Error) => void } | null = null;
    const c: Candados = {
      request(_n, op, cb) {
        if (op.ifAvailable && duenio) { cb(null); return Promise.resolve(); }
        if (op.steal && duenio) duenio.soltar(new Error('AbortError'));
        return new Promise((_ok, mal) => { duenio = { soltar: mal }; void cb({}); });
      },
    };
    return c;
  }

  it('la primera pestaña queda a cargo y la segunda ve el aviso', async () => {
    const c = candados();
    expect(await tomarPestana(c, false, () => {})).toBe(true);
    expect(await tomarPestana(c, false, () => {})).toBe(false);
  });

  it('si la segunda toma el control, la primera pasa a pausa', async () => {
    const c = candados(); let pausa = false;
    expect(await tomarPestana(c, false, () => { pausa = true; })).toBe(true);
    expect(await tomarPestana(c, true, () => {})).toBe(true);
    await new Promise(r => setTimeout(r, 0));
    expect(pausa).toBe(true);
  });

  it('sin candados en el navegador (o si los bloquea) la app sigue como antes', async () => {
    expect(await tomarPestana(undefined, false, () => {})).toBe(true);
    const roto: Candados = { request: () => Promise.reject(new Error('SecurityError')) };
    expect(await tomarPestana(roto, false, () => {})).toBe(true);
  });
});
