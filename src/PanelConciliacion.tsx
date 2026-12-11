// Conciliación bancaria formal (paso 1): el libro (facturas pagadas o cobradas, F29, gastos con boleta y partidas a mano)
// contra la cartola del mes. Muestra lo conciliado, lo en tránsito, lo no registrado y los posibles duplicados,
// y el saldo conciliado. Equivale a la hoja "Conciliación" del Excel.
import { useMemo, useState } from 'react';
import type { Documento } from './nucleo/rcv';
import type { Movimiento } from './nucleo/cartola';
import type { F29 } from './nucleo/f29';
import type { Boleta } from './nucleo/boletas';
import { conciliar, partidasLibro, asociarBoletas, conciliacionCSV, mesesBanco, finDeMes, type ConfigConciliacion, type EstadoConc } from './nucleo/conciliacion';
import { periodoLegible } from './nucleo/lector';
import { pesos } from './formato';
import { descargarTexto, fechaCorta, hoyISO } from './descarga';

interface Props {
  movs: Movimiento[]; docs: Documento[]; f29s: F29[]; boletas: Boleta[]; cfg: ConfigConciliacion; razonSocial: string;
  onCfg: (c: ConfigConciliacion) => void;
  onAsociar: (movs: Movimiento[], boletas: Boleta[]) => void;
}
const CLASE: Record<EstadoConc, string> = { Conciliado: 'verde', Clasificado: 'anil', 'En tránsito': 'ambar', 'Cargo no registrado': 'rojo', 'Abono no registrado': 'rojo', 'Posible duplicado': 'rojo' };
const ESTADOS: EstadoConc[] = ['Conciliado', 'Clasificado', 'En tránsito', 'Cargo no registrado', 'Abono no registrado', 'Posible duplicado'];

export default function PanelConciliacion({ movs, docs, f29s, boletas, cfg, razonSocial, onCfg, onAsociar }: Props) {
  const meses = useMemo(() => mesesBanco(movs), [movs]);
  const cuentas = useMemo(() => [...new Set(movs.map(m => m.cuenta).filter(Boolean))].sort(), [movs]);
  const [mes, setMes] = useState(meses[0] ?? '');
  const [cuenta, setCuenta] = useState('');
  const [filtro, setFiltro] = useState<EstadoConc | ''>('');
  const [manual, setManual] = useState({ fecha: hoyISO(), glosa: '', monto: '', lado: 'sale' as 'entra' | 'sale' });
  const partidas = useMemo(() => partidasLibro(docs, f29s, boletas, cfg.manuales), [docs, f29s, boletas, cfg.manuales]);
  const c = useMemo(() => (mes ? conciliar(movs, partidas, { desde: `${mes}-01`, hasta: finDeMes(mes), cuenta, tolerancia: cfg.tolerancia }) : null), [movs, partidas, mes, cuenta, cfg.tolerancia]);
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

  return (
    <div className="borrador conciliacion">
      <div className="borrador-cab">
        <h3>Conciliación bancaria</h3>
        <select value={mes} onChange={e => setMes(e.target.value)} aria-label="Mes a conciliar">{meses.map(m => <option key={m} value={m}>{periodoLegible(m)}</option>)}</select>
        {cuentas.length > 1 && <select value={cuenta} onChange={e => setCuenta(e.target.value)} aria-label="Cuenta"><option value="">Todas las cuentas</option>{cuentas.map(x => <option key={x}>{x}</option>)}</select>}
        <label className="vacio">Tolerancia <input type="number" min={0} max={15} value={cfg.tolerancia} style={{ width: '4em' }}
          onChange={e => onCfg({ ...cfg, tolerancia: Math.max(0, Math.min(15, Number(e.target.value) || 0)) })} /> días</label>
        <button className="boton secundario" onClick={() => descargarTexto(`Conciliacion_${mes}.csv`, conciliacionCSV(c, razonSocial))}>Descargar CSV</button>
      </div>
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
