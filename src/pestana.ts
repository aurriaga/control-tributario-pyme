// Una sola pestaña edita los datos a la vez. Cada pestaña guarda una copia de los datos en memoria; si dos pestañas
// editan, la que guarda última borra lo que hizo la otra. Con el candado del navegador (Web Locks) la primera pestaña
// queda a cargo; una pestaña nueva puede tomar el control y la anterior pasa a solo lectura.

export const CANDADO = 'control-tributario-editor';

type Candado = object | null;
export interface Candados {
  request(nombre: string, opciones: { ifAvailable?: boolean; steal?: boolean }, cb: (c: Candado) => unknown): Promise<unknown>;
}

/** Pide el candado de edición. true: esta pestaña queda a cargo. false: otra pestaña ya lo tiene.
 *  Con tomar=true se lo quita a la otra pestaña. Si después otra pestaña lo toma, se llama alPerder.
 *  Si el navegador no tiene candados (o no deja usarlos), la app sigue como antes. */
export function tomarPestana(candados: Candados | undefined, tomar: boolean, alPerder: () => void): Promise<boolean> {
  if (!candados) return Promise.resolve(true);
  return new Promise(res => {
    let decidido = false;
    const decidir = (v: boolean) => { if (!decidido) { decidido = true; res(v); } };
    candados.request(CANDADO, tomar ? { steal: true } : { ifAvailable: true }, c => {
      if (!c) { decidir(false); return; }
      decidir(true);
      return new Promise<void>(() => { /* el candado queda tomado mientras la pestaña esté abierta */ });
    }).catch(() => { if (decidido) alPerder(); else decidir(true); });
  });
}

const PEDIR = 'ctp-tomar-pestana';
/** Recarga esta pestaña para que tome el control de la app. */
export function usarEnEstaPestana() { try { sessionStorage.setItem(PEDIR, '1'); } catch { /* sin almacenamiento */ } location.reload(); }
/** true si esta pestaña se recargó para tomar el control (y lo olvida). */
export function pidioTomar(): boolean {
  try { const v = sessionStorage.getItem(PEDIR) === '1'; sessionStorage.removeItem(PEDIR); return v; } catch { return false; }
}
