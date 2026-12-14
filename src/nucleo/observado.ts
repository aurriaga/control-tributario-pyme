// Período observado: qué fechas cubre cada resumen de la app, dicho en palabras ("del 1 al 14 de diciembre de 2026").
// Así quien lee el Inicio, el Panel del mes o el Resumen del año sabe de qué días son las cifras y hasta cuándo llegan
// los datos cargados.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

const partes = (iso: string) => {
  const m = iso.match(ISO);
  if (!m) return null;
  return { a: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
};

/** "14 de diciembre de 2026" (o el texto tal cual si no es AAAA-MM-DD). */
export function fechaEnPalabras(iso: string): string {
  const p = partes(iso);
  return p ? `${p.d} de ${MESES[p.m - 1]} de ${p.a}` : iso;
}

/** Último día del mes AAAA-MM, como AAAA-MM-DD. */
export function finDeMes(mes: string): string {
  const a = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7));
  return `${mes}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

/** Rango en palabras: "14 de diciembre de 2026", "del 1 al 14 de diciembre de 2026",
 * "del 28 de noviembre al 4 de diciembre de 2026" o "del 28 de diciembre de 2026 al 3 de enero de 2027". */
export function rangoEnPalabras(desde: string, hasta: string): string {
  const a = partes(desde), b = partes(hasta);
  if (!a || !b) return `del ${desde} al ${hasta}`;
  if (desde === hasta) return fechaEnPalabras(desde);
  if (a.a === b.a && a.m === b.m) return `del ${a.d} al ${b.d} de ${MESES[b.m - 1]} de ${b.a}`;
  if (a.a === b.a) return `del ${a.d} de ${MESES[a.m - 1]} al ${b.d} de ${MESES[b.m - 1]} de ${b.a}`;
  return `del ${fechaEnPalabras(desde)} al ${fechaEnPalabras(hasta)}`;
}

export interface Observado { desde: string; hasta: string; enCurso: boolean; texto: string }

/** Lo que cubre un mes AAAA-MM visto el día "hoy": si es el mes en curso, llega solo hasta hoy. */
export function mesObservado(periodo: string, hoy: string): Observado {
  const desde = `${periodo}-01`, fin = finDeMes(periodo);
  const enCurso = hoy >= desde && hoy < fin;
  const hasta = enCurso ? hoy : fin;
  return { desde, hasta, enCurso, texto: rangoEnPalabras(desde, hasta) + (enCurso ? ', mes en curso' : '') };
}

/** Lo que cubre un año visto el día "hoy": si es el año en curso, llega solo hasta hoy. */
export function anioObservado(anio: number, hoy: string): Observado {
  const desde = `${anio}-01-01`, fin = `${anio}-12-31`;
  const enCurso = hoy >= desde && hoy < fin;
  const hasta = enCurso ? hoy : fin;
  return { desde, hasta, enCurso, texto: rangoEnPalabras(desde, hasta) + (enCurso ? ', año en curso' : '') };
}

/** La fecha más reciente entre las dadas que no pase de hoy (las vacías o mal escritas no cuentan). */
export function ultimaFecha(fechas: Iterable<string | undefined | null>, hoy: string): string | null {
  let ultima: string | null = null;
  for (const f of fechas) if (f && ISO.test(f) && f <= hoy && (!ultima || f > ultima)) ultima = f;
  return ultima;
}
