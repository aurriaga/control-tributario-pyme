// Bandeja "Revisar lo subido": las boletas y facturas que llegan por foto, PDF o XML esperan aquí hasta que el usuario
// confirma la categoría, el medio de pago o el plazo. Recién entonces pasan a "Gastos con boleta" o a "Compras y ventas".
import type { Boleta, MedioPago } from './nucleo/boletas';
import { MEDIOS_PAGO } from './nucleo/boletas';
import type { Documento } from './nucleo/rcv';
import { confirmar, editarBoleta, editarFactura, observacionesItem, tituloItem, type ItemBandeja } from './nucleo/bandeja';
import { SelCategoria } from './PanelGastos';
import { esSegura } from './nucleo/sugerirBoleta';
import { pesos } from './formato';
import { fechaCorta, hoyISO } from './descarga';

interface Props {
  bandeja: ItemBandeja[]; boletas: Boleta[]; docs: Documento[];
  onBandeja: (b: ItemBandeja[]) => void;
  onConfirmar: (r: { boletas: Boleta[]; docs: Documento[]; omitidos: number; resto: ItemBandeja[] }) => void;
}

export default function RevisarSubido({ bandeja, boletas, docs, onBandeja, onConfirmar }: Props) {
  if (!bandeja.length) return null;
  const hoy = hoyISO();
  const cambiar = (x: ItemBandeja) => onBandeja(bandeja.map(i => (i.id === x.id ? x : i)));
  const pasar = (ids: string[]) => onConfirmar(confirmar(bandeja, ids, { boletas, docs }));
  const sinCategoria = bandeja.filter(x => x.boleta && !x.boleta.categoria).length;
  const seguras = bandeja.filter(esSegura).map(x => x.id);
  const sugeridas = bandeja.filter(x => x.sugerida).length;
  return (
    <section className="libros revisar-subido" aria-labelledby="revisar-titulo">
      <div className="mesa-titulo">
        <h2 id="revisar-titulo">Revisar lo subido ({bandeja.length})</h2>
        <div className="revisar-botones">
          {seguras.length > 0 && <button className="boton" onClick={() => pasar(seguras)}>Confirmar {seguras.length === 1 ? 'la segura' : `las ${seguras.length} seguras`}</button>}
          <button className={`boton${seguras.length ? ' secundario' : ''}`} onClick={() => pasar(bandeja.map(x => x.id))}>Pasar todo a los libros</button>
        </div>
      </div>
      <p className="vacio sin-margen">Lo que subes queda aquí hasta que lo confirmes, para que no entre a los libros una cifra mal leída.
        {sugeridas > 0 && ` Riffo Junior propuso la categoría de ${sugeridas === 1 ? 'una boleta' : `${sugeridas} boletas`}; "Confirmar las seguras" pasa las que tienen la categoría clara y las cifras bien leídas.`}
        {sinCategoria > 0 && ` ${sinCategoria === 1 ? 'Una boleta no tiene' : `${sinCategoria} boletas no tienen`} categoría: puedes ponérsela ahora o después en "Gastos con boleta".`}</p>
      <ul className="revisar-lista">{bandeja.map(x => {
        const obs = observacionesItem(x, hoy);
        return (
          <li key={x.id} className={x.repetido ? 'repetido' : ''}>
            <div className="revisar-cab">
              <span className={`chip ${x.tipo === 'boleta' ? 'ambar' : 'anil'}`}>{x.tipo === 'boleta' ? 'Boleta' : x.doc?.libro === 'VENTA' ? 'Venta' : 'Compra'}</span>
              <b>{tituloItem(x)}</b>
              <span className="n">{pesos(x.boleta?.total ?? x.doc?.total ?? 0)}</span>
            </div>
            {x.boleta && (
              <div className="regla-opciones">
                <label>Fecha <input type="date" value={x.boleta.fecha} onChange={e => cambiar(editarBoleta(x, { fecha: e.target.value }))} /></label>
                <label>Total <input inputMode="numeric" value={x.boleta.total || ''} style={{ width: '8em' }}
                  onChange={e => cambiar(editarBoleta(x, { total: Number(e.target.value.replace(/\D/g, '')) || 0 }))} aria-label="Total de la boleta" /></label>
                <label>Categoría <SelCategoria valor={x.boleta.categoria} onCambio={v => cambiar(editarBoleta(x, { categoria: v }))} /></label>
                <label>Pagada con <select value={x.boleta.medioPago} onChange={e => cambiar(editarBoleta(x, { medioPago: e.target.value as MedioPago }))}>
                  {MEDIOS_PAGO.map(m => <option key={m}>{m}</option>)}</select></label>
              </div>)}
            {x.doc && (
              <div className="regla-opciones">
                <span>Emitida el {fechaCorta(x.doc.fechaEmision)}, RUT {x.doc.rutContraparte}, neto {pesos(x.doc.neto)}, IVA {pesos(x.doc.iva)}</span>
                <label>Plazo de pago <input type="number" min={0} max={365} value={x.doc.plazoDias} style={{ width: '5em' }}
                  onChange={e => cambiar(editarFactura(x, { plazoDias: Number(e.target.value) || 0 }))} /> días</label>
              </div>)}
            {x.sugerida && x.boleta?.categoria === x.sugerida.categoria && (
              <p className={`riffo-sugiere ${x.sugerida.fuerza}`}><b>Riffo Junior sugiere {x.sugerida.categoria}.</b> {x.sugerida.motivo}
                {x.sugerida.fuerza === 'media' && ' Revísala antes de confirmar.'}</p>)}
            {obs.map((o, i) => <p key={i} className="aviso">{o}</p>)}
            <p className="revisar-pie"><span className="vacio">{x.archivo}</span>
              <button className="boton chico" onClick={() => pasar([x.id])}>Pasar a los libros</button>
              <button className="enlace peligro" onClick={() => onBandeja(bandeja.filter(i => i.id !== x.id))}>Descartar</button></p>
          </li>);
      })}</ul>
    </section>
  );
}
