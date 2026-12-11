// Conciliación bancaria formal (paso 1): el libro (facturas pagadas o cobradas, F29, gastos con boleta y partidas a mano)
// contra la cartola del mes. Muestra lo conciliado, lo en tránsito, lo no registrado y los posibles duplicados,
// y el saldo conciliado. Equivale a la hoja "Conciliación" del Excel. Se puede cuadrar el día (hoy, ayer, últimos 7 días)
// o el mes, y anotar a mano lo que se vio en el banco cuando todavía no se descarga la cartola.
import { useMemo, useState } from 'react';
import type { Documento } from './nucleo/rcv';
import type { Movimiento } from './nucleo/cartola';
import type { F29 } from './nucleo/f29';
import type { Boleta } from './nucleo/boletas';
import { conciliar, partidasLibro, asociarBoletas, conciliacionCSV, mesesBanco, finDeMes, type ConfigConciliacion, type EstadoConc } from './nucleo/conciliacion';
import { periodoLegible } from './nucleo/lector';
import { pesos } from './formato';
import { descargarTexto, fechaCorta, hoyISO } from './descarga';
import { RANGOS, fechasRango, movimientoManual, esAnotado, type Rango } from './nucleo/estadoDia';

interface Props {
  movs: Movimiento[]; docs: Documento[]; f29s: F29[]; boletas: Boleta[]; cfg: ConfigConciliacion; razonSocial: string;
  onCfg: (c: ConfigConciliacion) => void;
  onAsociar: (movs: Movimiento[], boletas: Boleta[]) => void;
  onMovs: (movs: Movimiento[]) => void;
}
const CLASE: Record<EstadoConc, string> = { Conciliado: 'verde', Clasificado: 'anil', 'En tránsito': 'ambar', 'Cargo no registrado': 'rojo', 'Abono no registrado': 'rojo', 'Posible duplicado': 'rojo' };
const ESTADOS: EstadoConc[] = ['Conciliado', 'Clasificado', 'En tránsito', 'Cargo no registrado', 'Abono no registrado', 'Posible duplicado'];

export default function PanelConciliacion({ movs, docs, f29s, boletas, cfg, razonSocial, onCfg, onAsociar, onMovs }: Props) {
  const hoy = hoyISO();
  const meses = useMemo(() => { const m = mesesBanco(movs); return m.length ? m : [hoy.slice(0, 7)]; }, [movs, hoy]);
  const cuentas = useMemo(() => [...new Set(movs.map(m => m.cuenta).filter(Boolean))].sort(), [movs]);
  const [mes, setMes] = useState(meses[0] ?? '');
  const [cuenta, setCuenta] = useState('');
  const [filtro, setFiltro] = useState<EstadoConc | ''>('');
  const [manual, setManual] = useState({ fecha: hoy, glosa: '', monto: '', lado: 'sale' as 'entra' | 'sale' });
  const [rango, setRango] = useState<Rango>('7dias');
  const [anotar, setAnotar] = useState({ fecha: hoy, descripcion: '', monto: '', lado: 'sale' as 'entra' | 'sale' });
  const anotados = useMemo(() => movs.filter(esAnotado), [movs]);
  const partidas = useMemo(() => partidasLibro(docs, f29s, boletas, cfg.manuales), [docs, f29s, boletas, cfg.manuales]);
  const c = useMemo(() => {
    if (!mes) return null;
    const { desde, hasta } = rango === 'mes' ? { desde: `${mes}-01`, hasta: finDeMes(mes) } : fechasRango(rango, hoy);
    return conciliar(movs, partidas, { desde, hasta, cuenta, tolerancia: cfg.tolerancia });
  }, [movs, partidas, mes, cuenta, cfg.tolerancia, rango, hoy]);
  if (!c) return null;
  const r = c.resumen;
  const filas = filtro ? c.filas.filter(f => f.estado === filtro) : c.filas;
  const asociables = c.filas.filter(f => f.asociable).length;

  function agregarManual() {
    const monto = Math.round(Number(manual.monto.replace(/\./g, '').replace(',', '.')));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(manual.fecha) || !manual.glosa.trim() || !(monto > 0)) { alert('Completa la fecha, la glosa y el monto.'); return; }
    const id = `${manual.fecha}|${Date.now()}`;
    onCfg({ ...cfg, manuales: [...cfg.manuales, { id, fecha: manual.fecha, glosa: manual.glosa.trim(), monto: manual.lado === 'entra' ? monto : -monto }] });
    setManual(m => ({ ...m, glosa: '', monto: '' }));
  }
  function agregarAnotado() {
    const monto = Math.round(Number(anotar.monto.replace(/\./g, '').replace(',', '.')));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(anotar.fecha) || !(monto > 0)) { alert('Completa la fecha y el monto.'); return; }
    const unaCuenta = cuentas.filter(x => x !== 'Anotado a mano');
    onMovs([...movs, movimientoManual({ fecha: anotar.fecha, descripcion: anotar.descripcion, monto: anotar.lado === 'entra' ? monto : -monto, cuenta: cuenta || (unaCuenta.length === 1 ? unaCuenta[0] : '') })]);
    setAnotar(a => ({ ...a, descripcion: '', monto: '' }));
  }
  const nombreRango = rango === 'mes' ? periodoLegible(mes) : `${RANGOS.find(x => x.id === rango)!.texto.toLowerCase()} (${fechaCorta(c.desde)}${c.desde !== c.hasta ? ` al ${fechaCorta(c.hasta)}` : ''})`;

  return (
    <div className="borrador conciliacion">
      <div className="borrador-cab">
        <h3>Conciliación bancaria</h3>
        <span className="rangos" role="group" aria-label="Período a conciliar">{RANGOS.map(x => (
          <button key={x.id} className={`enlace ${rango === x.id ? 'activo' : ''}`} aria-pressed={rango === x.id} onClick={() => setRango(x.id)}>{x.texto}</button>))}</span>
        {rango === 'mes' && <select value={mes} onChange={e => setMes(e.target.value)} aria-label="Mes a conciliar">{meses.map(m => <option key={m} value={m}>{periodoLegible(m)}</option>)}</select>}
        {cuentas.length > 1 && <select value={cuenta} onChange={e => setCuenta(e.target.value)} aria-label="Cuenta"><option value="">Todas las cuentas</option>{cuentas.map(x => <option key={x}>{x}</option>)}</select>}
        <label className="vacio">Tolerancia <input type="number" min={0} max={15} value={cfg.tolerancia} style={{ width: '4em' }}
          onChange={e => onCfg({ ...cfg, tolerancia: Math.max(0, Math.min(15, Number(e.target.value) || 0)) })} /> días</label>
        <button className="boton secundario" onClick={() => descargarTexto(`Conciliacion_${c.desde}_${c.hasta}.csv`, conciliacionCSV(c, razonSocial))}>Descargar CSV</button>
      </div>
      <p className="sin-margen"><b>Cuadrando {nombreRango}.</b>{c.filas.length === 0 && ' No hay movimientos del banco ni del libro en estas fechas.'}</p>
      <p className="vacio">El libro es lo que la app ya sabe: facturas marcadas como pagadas o cobradas, F29 presentados, gastos con boleta y lo que agregues a mano.
        Cada movimiento del banco se calza con el libro por su factura o por el monto, con {cfg.tolerancia} días de diferencia como máximo.</p>
      <div className="desliza"><table>
        <tbody>
          <tr><td>Saldo según cartola al {fechaCorta(c.hasta)}</td><td className="n">{r.saldoCartola === null ? 'La cartola no trae saldo' : pesos(r.saldoCartola)}</td></tr>
          <tr><td>Más depósitos en tránsito (en el libro, no en el banco)</td><td className="n">{pesos(r.transitoEntra)}</td></tr>
          <tr><td>Menos pagos en tránsito (en el libro, no en el banco)</td><td className="n">{pesos(r.transitoSale)}</td></tr>
          <tr><td><b>Saldo conciliado</b></td><td className="n"><b>{r.saldoConciliado === null ? '—' : pesos(r.saldoConciliado)}</b></td></tr>
          <tr><td>Cargos del banco que no están en el libro</td><td className={`n ${r.noRegistradoCargos ? 'neg' : ''}`}>{pesos(r.noRegistradoCargos)}</td></tr>
          <tr><td>Abonos del banco que no están en el libro</td><td className="n">{pesos(r.noRegistradoAbonos)}</td></tr>
          {r.duplicados > 0 && <tr><td>Posibles duplicados</td><td className="n neg">{pesos(r.duplicados)}</td></tr>}
        </tbody>
      </table></div>
      <p className="sug-botones">
        <button className={`enlace ${filtro === '' ? 'activo' : ''}`} onClick={() => setFiltro('')}>Todos ({c.filas.length})</button>
        {ESTADOS.filter(e => r.conteo[e]).map(e => <button key={e} className={`enlace ${filtro === e ? 'activo' : ''}`} onClick={() => setFiltro(e)}>{e} ({r.conteo[e]})</button>)}
        {asociables > 0 && <button className="boton secundario" onClick={() => { const x = asociarBoletas(c, movs, boletas); onAsociar(x.movs, x.boletas); }}>
          Asociar {asociables} gasto{asociables > 1 ? 's' : ''} con boleta</button>}
      </p>
      <div className="desliza"><table>
        <thead><tr><th>Estado</th><th>Fecha</th><th>Glosa</th><th>Origen</th><th className="n">Monto</th><th className="n">Días</th></tr></thead>
        <tbody>{filas.slice(0, 300).map((f, i) => (
          <tr key={(f.mov ?? '') + (f.partida ?? '') + i}><td><span className={`chip ${CLASE[f.estado]}`}>{f.estado}</span></td><td>{fechaCorta(f.fecha)}</td>
            <td>{f.glosa}</td><td>{f.origen ?? (f.mov ? 'Banco' : '')}</td><td className={`n ${f.monto < 0 ? 'neg' : ''}`}>{pesos(f.monto)}</td><td className="n">{f.dias ?? ''}</td></tr>))}</tbody>
      </table></div>
      {filas.length > 300 && <p className="vacio">Se muestran 300 de {filas.length}. El CSV las trae todas.</p>}

      <details className="detalle" open={!movs.some(m => !esAnotado(m)) || undefined}><summary>Movimientos del banco anotados a mano ({anotados.length})</summary>
        <p className="vacio">Si hoy todavía no descargas la cartola, anota lo que viste en el banco en línea. Cuando cargues la cartola, los anotados con la misma fecha y monto se reemplazan solos.</p>
        <div className="sug-botones">
          <input type="date" value={anotar.fecha} onChange={e => setAnotar(a => ({ ...a, fecha: e.target.value }))} aria-label="Fecha del movimiento" />
          <input placeholder="Descripción (ej.: transferencia de cliente)" value={anotar.descripcion} onChange={e => setAnotar(a => ({ ...a, descripcion: e.target.value }))} aria-label="Descripción del movimiento" />
          <select value={anotar.lado} onChange={e => setAnotar(a => ({ ...a, lado: e.target.value as 'entra' | 'sale' }))} aria-label="Entra o sale del banco"><option value="sale">Salió del banco</option><option value="entra">Entró al banco</option></select>
          <input inputMode="numeric" placeholder="Monto" value={anotar.monto} onChange={e => setAnotar(a => ({ ...a, monto: e.target.value }))} aria-label="Monto del movimiento" />
          <button className="boton secundario" onClick={agregarAnotado}>Anotar</button>
        </div>
        {anotados.length > 0 && <ul>{anotados.map(m => <li key={m.clave}>{fechaCorta(m.fecha)} {m.descripcion} <b>{pesos(m.abono - m.cargo)}</b>{' '}
          <button className="enlace peligro" onClick={() => onMovs(movs.filter(x => x.clave !== m.clave))}>Quitar</button></li>)}</ul>}
      </details>

      <details className="detalle"><summary>Partidas del libro a mano ({cfg.manuales.length})</summary>
        <p className="vacio">Para un cheque girado, un depósito o un pago que todavía no está en ningún documento cargado.</p>
        <div className="sug-botones">
          <input type="date" value={manual.fecha} onChange={e => setManual(m => ({ ...m, fecha: e.target.value }))} aria-label="Fecha" />
          <input placeholder="Glosa" value={manual.glosa} onChange={e => setManual(m => ({ ...m, glosa: e.target.value }))} aria-label="Glosa" />
          <select value={manual.lado} onChange={e => setManual(m => ({ ...m, lado: e.target.value as 'entra' | 'sale' }))} aria-label="Entra o sale"><option value="sale">Sale del banco</option><option value="entra">Entra al banco</option></select>
          <input inputMode="numeric" placeholder="Monto" value={manual.monto} onChange={e => setManual(m => ({ ...m, monto: e.target.value }))} aria-label="Monto" />
          <button className="boton secundario" onClick={agregarManual}>Agregar</button>
        </div>
        {cfg.manuales.length > 0 && <ul>{cfg.manuales.map(p => <li key={p.id}>{fechaCorta(p.fecha)} {p.glosa} <b>{pesos(p.monto)}</b>{' '}
          <button className="enlace peligro" onClick={() => onCfg({ ...cfg, manuales: cfg.manuales.filter(x => x.id !== p.id) })}>Quitar</button></li>)}</ul>}
      </details>
    </div>
  );
}
