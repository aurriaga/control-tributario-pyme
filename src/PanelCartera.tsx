// Cartera por cobrar y por pagar (paso 2): lo pendiente con su vencimiento, días de atraso, tramos de antigüedad
// y el aviso de la Ley 21.131 (pago a 30 días). Equivale a la hoja "Cartera" del Excel.
import { useMemo, useState } from 'react';
import type { Documento } from './nucleo/rcv';
import { cartera, carteraCSV, cambiarPlazo, porContraparte, TRAMOS, PLAZO_LEY_21131, type LadoCartera, type Situacion } from './nucleo/cartera';
import { pesos } from './formato';
import { descargarTexto, fechaCorta, hoyISO } from './descarga';
import { claveDe, guardarDato, leerDato } from './almacen';

interface Props { docs: Documento[]; empresa: string; onDoc: (d: Documento) => void }
const CLASE: Record<Situacion, string> = { Vencida: 'rojo', 'Por vencer': 'ambar', 'Al día': 'verde', 'Nota de crédito': 'anil' };

export default function PanelCartera({ docs, empresa, onDoc }: Props) {
  const [hoy, setHoy] = useState(hoyISO());
  const [lado, setLado] = useState<'cobrar' | 'pagar'>('cobrar');
  const [agrupar, setAgrupar] = useState(false);
  const claveTasa = claveDe(empresa, 'tasaMora');      // la tasa de mora es de cada empresa y va en el respaldo
  const [tasa, setTasa] = useState(() => leerDato<string>(claveTasa, ''));
  const tasaAnual = Number(tasa.replace(',', '.'));
  const c = useMemo(() => cartera(docs, hoy, { empresa, tasaAnual: tasaAnual > 0 ? tasaAnual : undefined }), [docs, hoy, empresa, tasaAnual]);
  const porClave = useMemo(() => new Map(docs.map(d => [d.clave, d])), [docs]);
  const l: LadoCartera = c[lado];
  const alertas = l.filas.filter(f => f.alerta).length;

  return (
    <section className="libros cartera">
      <h2>Cobrar y pagar</h2>
      <p className="bajada chica">Facturas que faltan por cobrar a clientes y por pagar a proveedores. Una factura deja la lista cuando el banco la marca como cobrada o pagada.</p>
      <div className="borrador-cab">
        <button className={`boton ${lado === 'cobrar' ? '' : 'secundario'}`} onClick={() => setLado('cobrar')}>Por cobrar {pesos(c.cobrar.total)}</button>
        <button className={`boton ${lado === 'pagar' ? '' : 'secundario'}`} onClick={() => setLado('pagar')}>Por pagar {pesos(c.pagar.total)}</button>
        <label className="vacio">Al <input type="date" value={hoy} onChange={e => e.target.value && setHoy(e.target.value)} /></label>
        <button className="boton secundario" onClick={() => descargarTexto(`Cartera_${hoy}.csv`, carteraCSV(c))}>Descargar CSV</button>
      </div>
      <div className="desliza"><table>
        <thead><tr><th>Vencido</th>{TRAMOS.map(t => <th key={t} className="n">{t}</th>)}<th className="n">Total</th></tr></thead>
        <tbody><tr><td className={l.vencido ? 'neg' : ''}>{pesos(l.vencido)}</td>{TRAMOS.map(t => <td key={t} className="n">{pesos(l.porTramo[t])}</td>)}<td className="n"><b>{pesos(l.total)}</b></td></tr></tbody>
      </table></div>
      {alertas > 0 && <p className="aviso">{alertas} factura{alertas > 1 ? 's' : ''} con aviso de la Ley 21.131: plazo pactado sobre {PLAZO_LEY_21131} días, o más de {PLAZO_LEY_21131} días desde su recepción sin pagarse.
        La ley fija 30 días corridos desde la recepción como plazo general. Uno mayor necesita un acuerdo por escrito, no abusivo e inscrito en el registro del Ministerio de Economía dentro de 5 días hábiles; si no, rige el de 30 días (fuente: Ley 21.131, bcn.cl; confianza alta).</p>}
      {l.comision > 0 && <div className="aviso">
        <p>Si {lado === 'cobrar' ? 'cobras' : 'te cobran'} la mora de la Ley 21.131, se suma la comisión de cobranza del 1% del saldo: <b>{pesos(l.comision)}</b>
          {l.interes !== null && <> y el interés por mora: <b>{pesos(l.interes)}</b></>}.</p>
        <p className="chica">El interés es el corriente para operaciones no reajustables en moneda nacional de más de 90 días, que publica la CMF.
          Escribe la tasa anual vigente y la app lo cuenta por días de atraso sobre base 360. Confianza media en este cálculo: confírmalo antes de cobrarlo.{' '}
          <label>Tasa anual (%) <input type="number" min={0} step="0.01" value={tasa} style={{ width: '5.5em' }}
            onChange={e => { setTasa(e.target.value); guardarDato(claveTasa, e.target.value); }} /></label></p>
      </div>}
      <p className="sug-botones"><button className={`enlace ${!agrupar ? 'activo' : ''}`} onClick={() => setAgrupar(false)}>Factura por factura</button>
        <button className={`enlace ${agrupar ? 'activo' : ''}`} onClick={() => setAgrupar(true)}>Por {lado === 'cobrar' ? 'cliente' : 'proveedor'}</button></p>
      {l.filas.length === 0 ? <p className="vacio">No hay nada pendiente {lado === 'cobrar' ? 'por cobrar' : 'por pagar'} con factura una a una. El resumen del RCV no trae facturas, así que no entra aquí.</p>
        : agrupar ? (
          <div className="desliza"><table>
            <thead><tr><th>{lado === 'cobrar' ? 'Cliente' : 'Proveedor'}</th><th>RUT</th><th className="n">Facturas</th><th className="n">Vencido</th><th className="n">Saldo</th><th className="n">Mayor atraso</th></tr></thead>
            <tbody>{porContraparte(l.filas).map(x => <tr key={x.rut}><td>{x.nombre}</td><td>{x.rut}</td><td className="n">{x.n}</td><td className={`n ${x.vencido ? 'neg' : ''}`}>{pesos(x.vencido)}</td>
              <td className="n">{pesos(x.saldo)}</td><td className="n">{x.maxAtraso ? `${x.maxAtraso} días` : '—'}</td></tr>)}</tbody>
          </table></div>)
        : (
          <div className="desliza"><table>
            <thead><tr><th>Situación</th><th>Vence</th><th className="n">Atraso</th><th>{lado === 'cobrar' ? 'Cliente' : 'Proveedor'}</th><th className="n">Folio</th><th>Emisión</th><th className="n">Plazo</th><th className="n">Saldo</th><th className="n">Mora Ley 21.131</th><th>Aviso</th></tr></thead>
            <tbody>{l.filas.map(f => (
              <tr key={f.clave}><td><span className={`chip ${CLASE[f.situacion]}`}>{f.situacion}</span></td><td>{fechaCorta(f.vence)}</td><td className="n">{f.diasAtraso || ''}</td>
                <td>{f.contraparte}</td><td className="n">{f.folio}</td><td>{fechaCorta(f.emision)}</td>
                <td className="n"><input type="number" min={0} max={365} value={f.plazo} style={{ width: '4.5em' }} aria-label={`Plazo en días del folio ${f.folio}`}
                  onChange={e => { const d = porClave.get(f.clave); if (d) onDoc(cambiarPlazo(d, Number(e.target.value) || 0)); }} /></td>
                <td className={`n ${f.saldo < 0 ? 'neg' : ''}`}>{pesos(f.saldo)}</td>
                <td className="n">{f.comision ? pesos(f.comision + (f.interes ?? 0)) : ''}</td><td className="vacio">{f.alerta}</td></tr>))}</tbody>
          </table></div>)}
    </section>
  );
}
