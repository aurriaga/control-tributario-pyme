// Gastos con boleta (paso 4): boletas, vouchers y tickets de gastos menores, leídos de una foto (OCR) o escritos a mano.
// Cada boleta vigente entra a la contabilidad como gasto de su categoría, pagado con caja (efectivo) o con el banco.
import { useMemo, useState } from 'react';
import { nuevaBoleta, agregarBoletas, observacionesBoleta, resumenBoletas, MEDIOS_PAGO, TIPOS_BOLETA, type Boleta, type MedioPago, type TipoBoleta } from './nucleo/boletas';
import { CATEGORIAS_GASTO } from './nucleo/contabilidad';
import { periodoLegible } from './nucleo/lector';
import { pesos } from './formato';
import { fechaCorta, hoyISO } from './descarga';

interface Props { boletas: Boleta[]; onBoletas: (b: Boleta[]) => void; onCargar: () => void }
const vacia = () => ({ fecha: hoyISO(), tipo: 'Boleta' as TipoBoleta, numero: '', comercio: '', rutEmisor: '', detalle: '', total: '', medioPago: 'Efectivo' as MedioPago, categoria: '' });

export default function PanelGastos({ boletas, onBoletas, onCargar }: Props) {
  const meses = useMemo(() => [...new Set(boletas.map(b => b.fecha.slice(0, 7)))].sort().reverse(), [boletas]);
  const [mes, setMes] = useState('');
  const [f, setF] = useState(vacia());
  const [aviso, setAviso] = useState('');
  const lista = useMemo(() => boletas.filter(b => !mes || b.fecha.startsWith(mes)).sort((a, b) => b.fecha.localeCompare(a.fecha)), [boletas, mes]);
  const res = useMemo(() => resumenBoletas(boletas, mes), [boletas, mes]);
  const editar = (id: string, x: Partial<Boleta>) => onBoletas(boletas.map(b => (b.id === id ? { ...b, ...x } : b)));

  function agregar() {
    const total = Math.round(Number(f.total.replace(/\./g, '').replace(',', '.')));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha) || !(total > 0)) { setAviso('Completa al menos la fecha y el total.'); return; }
    const r = agregarBoletas(boletas, [nuevaBoleta({ ...f, total, archivo: 'Escrita a mano' })]);
    if (!r.agregadas) { setAviso('Esa boleta ya estaba (misma fecha, RUT, número y total).'); return; }
    onBoletas(r.boletas); setF(x => ({ ...vacia(), fecha: x.fecha, medioPago: x.medioPago })); setAviso('Boleta agregada.');
  }

  return (
    <section className="libros gastos">
      <h2>Gastos con boleta</h2>
      <p className="bajada chica">Boletas, vouchers y tickets de gastos menores. Sube la foto en "Cargar documentos" y la app lee la fecha, el comercio, el total y el medio de pago; o escríbela aquí.
        Las de efectivo salen de caja; las demás se calzan con el cargo del banco en la conciliación.</p>
      <div className="borrador">
        <div className="borrador-cab"><h3>Agregar a mano</h3><button className="boton secundario" onClick={onCargar}>Subir fotos</button></div>
        <div className="sug-botones">
          <input type="date" value={f.fecha} onChange={e => setF({ ...f, fecha: e.target.value })} aria-label="Fecha" />
          <select value={f.tipo} onChange={e => setF({ ...f, tipo: e.target.value as TipoBoleta })} aria-label="Tipo">{TIPOS_BOLETA.map(t => <option key={t}>{t}</option>)}</select>
          <input placeholder="N°" value={f.numero} onChange={e => setF({ ...f, numero: e.target.value })} aria-label="Número" style={{ width: '6em' }} />
          <input placeholder="Comercio" value={f.comercio} onChange={e => setF({ ...f, comercio: e.target.value })} aria-label="Comercio" />
          <input placeholder="RUT del comercio" value={f.rutEmisor} onChange={e => setF({ ...f, rutEmisor: e.target.value })} aria-label="RUT del comercio" style={{ width: '9em' }} />
          <input placeholder="Detalle" value={f.detalle} onChange={e => setF({ ...f, detalle: e.target.value })} aria-label="Detalle" />
          <input inputMode="numeric" placeholder="Total" value={f.total} onChange={e => setF({ ...f, total: e.target.value })} aria-label="Total" style={{ width: '7em' }} />
          <select value={f.medioPago} onChange={e => setF({ ...f, medioPago: e.target.value as MedioPago })} aria-label="Medio de pago">{MEDIOS_PAGO.map(m => <option key={m}>{m}</option>)}</select>
          <SelCategoria valor={f.categoria} onCambio={v => setF({ ...f, categoria: v })} />
          <button className="boton" onClick={agregar}>Agregar</button>
        </div>
        {aviso && <p className="vacio" role="status">{aviso}</p>}
      </div>

      {boletas.length === 0 ? <p className="vacio">Todavía no hay boletas.</p> : (<>
        <div className="borrador-cab">
          <select value={mes} onChange={e => setMes(e.target.value)} aria-label="Mes"><option value="">Todos los meses</option>{meses.map(m => <option key={m} value={m}>{periodoLegible(m)}</option>)}</select>
          <span className="vacio">{res.n} boletas vigentes por {pesos(res.total)}{res.porMedio.length ? ` · ${res.porMedio.map(([m, v]) => `${m} ${pesos(v)}`).join(' · ')}` : ''}</span>
        </div>
        {res.porCategoria.length > 0 && <p className="vacio">{res.porCategoria.map(([c, v]) => `${c}: ${pesos(v)}`).join(' · ')}</p>}
        <div className="desliza"><table>
          <thead><tr><th>Fecha</th><th>Comercio</th><th>N°</th><th className="n">Total</th><th>Medio</th><th>Categoría</th><th>Banco</th><th>Observación</th><th></th></tr></thead>
          <tbody>{lista.map(b => {
            const obs = observacionesBoleta(b);
            return (
              <tr key={b.id} className={b.estado === 'ANULADA' ? 'apagada' : ''}>
                <td>{fechaCorta(b.fecha)}</td><td>{b.comercio || '—'}{b.rutEmisor ? <span className="vacio"> {b.rutEmisor}</span> : null}</td><td>{b.numero}</td><td className="n">{pesos(b.total)}</td>
                <td><select value={b.medioPago} onChange={e => editar(b.id, { medioPago: e.target.value as MedioPago })} aria-label="Medio de pago">{MEDIOS_PAGO.map(m => <option key={m}>{m}</option>)}</select></td>
                <td><SelCategoria valor={b.categoria} onCambio={v => editar(b.id, { categoria: v })} /></td>
                <td>{b.movimiento ? <span className="chip verde">Asociada</span> : b.medioPago === 'Efectivo' ? 'Caja' : ''}</td>
                <td className="vacio">{obs.join(' ') || 'OK'}</td>
                <td><button className="enlace" onClick={() => editar(b.id, { estado: b.estado === 'ANULADA' ? 'VIGENTE' : 'ANULADA' })}>{b.estado === 'ANULADA' ? 'Reactivar' : 'Anular'}</button></td>
              </tr>);
          })}</tbody>
        </table></div>
        <button className="enlace peligro" onClick={() => { if (confirm('¿Borrar todas las boletas de gastos cargadas?')) onBoletas([]); }}>Borrar boletas</button>
      </>)}
    </section>
  );
}

export function SelCategoria({ valor, onCambio }: { valor: string; onCambio: (v: string) => void }) {
  return (
    <select value={valor} onChange={e => onCambio(e.target.value)} aria-label="Categoría del gasto">
      <option value="">Por revisar</option>
      {valor && !CATEGORIAS_GASTO.some(c => c.categoria === valor) && <option>{valor}</option>}
      {CATEGORIAS_GASTO.filter(c => c.grupo !== 'Activo fijo').map(c => <option key={c.categoria} title={c.descripcion}>{c.categoria}</option>)}
    </select>
  );
}
