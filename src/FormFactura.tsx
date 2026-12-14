// Factura escrita a mano (paso 3): para una factura suelta que no viene en el RCV ni en XML.
// La app calcula el IVA (19% del neto) y el total si no se escriben, y revisa lo que falta antes de guardar.
// Los campos van en cuatro grupos (Documento, Proveedor o cliente, Montos, Pago), cada uno con su título y
// cada campo con su nombre arriba, para que se lea igual en computador (dos columnas) y en celular (una).
import { useState, type FormEvent, type ReactNode } from 'react';
import type { Documento } from './nucleo/rcv';
import { documentoFactura, revisarFactura, TIPOS_FACTURA, TASA_IVA, type CamposFactura } from './nucleo/dte';
import { pesos } from './formato';
import { hoyISO } from './descarga';

interface Props { empresa: string; existe: (clave: string) => boolean; onAgregar: (d: Documento) => void }
const num = (s: string) => (s.trim() === '' ? undefined : Math.round(Number(s.replace(/\./g, '').replace(',', '.'))));

const VACIO = { folio: '', rutContraparte: '', razonSocial: '', exento: '', neto: '', iva: '', total: '' };

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return <fieldset className="ff-grupo"><legend>{titulo}</legend><div className="ff-campos">{children}</div></fieldset>;
}

export default function FormFactura({ empresa, existe, onAgregar }: Props) {
  const [f, setF] = useState({ libro: 'COMPRA' as 'VENTA' | 'COMPRA', tipoDoc: 33, fechaEmision: hoyISO(), plazoDias: '30', ...VACIO });
  const [avisos, setAvisos] = useState<string[]>([]);
  const campos = (): CamposFactura => ({
    libro: f.libro, tipoDoc: f.tipoDoc, folio: num(f.folio) ?? 0, fechaEmision: f.fechaEmision, rutContraparte: f.rutContraparte, razonSocial: f.razonSocial,
    exento: num(f.exento) ?? 0, neto: num(f.neto) ?? 0, iva: num(f.iva), total: num(f.total), plazoDias: num(f.plazoDias), observacion: 'Escrita a mano',
  });
  const neto = num(f.neto) ?? 0, exento = num(f.exento) ?? 0;
  const ivaCalc = Math.round(neto * TASA_IVA), iva = num(f.iva) ?? ivaCalc;
  const totalCalc = exento + neto + iva, total = num(f.total) ?? totalCalc;
  const quien = f.libro === 'VENTA' ? 'cliente' : 'proveedor';
  const vence = (() => {
    const d = Date.parse(f.fechaEmision), p = num(f.plazoDias);
    return Number.isNaN(d) || p === undefined ? '' : new Date(d + p * 86400000).toISOString().slice(0, 10).split('-').reverse().join('-');
  })();

  function guardar(e: FormEvent) {
    e.preventDefault();
    const c = campos(), o = revisarFactura(c);
    if (o.length) { setAvisos(o); return; }
    const d = documentoFactura(c, empresa, 'Factura a mano');
    if (existe(d.clave)) { setAvisos(['Ese documento ya está cargado (mismo RUT, tipo y folio).']); return; }
    onAgregar(d); setAvisos([`Guardada: ${d.razonSocial} folio ${d.folio} por ${pesos(d.total)}.`]);
    setF(x => ({ ...x, ...VACIO }));
  }

  const texto = (k: keyof typeof VACIO | 'plazoDias', nombre: string, extra: { monto?: boolean; ayuda?: string; ancho?: boolean; ph?: string } = {}) => (
    <label className={`ff-campo${extra.ancho ? ' ancho' : ''}`}>
      <span>{nombre}</span>
      <input value={f[k]} inputMode={extra.monto || k === 'folio' || k === 'plazoDias' ? 'numeric' : undefined} className={extra.monto ? 'n' : undefined}
        placeholder={extra.ph} autoComplete="off" onChange={e => setF({ ...f, [k]: e.target.value })} />
      {extra.ayuda && <small>{extra.ayuda}</small>}
    </label>);

  return (
    <details className="detalle"><summary>Agregar una factura a mano</summary>
      <p className="vacio">Para una factura suelta en papel o PDF que no aparece en el RCV. Si tienes el XML del SII o el PDF, súbelo en "Cargar documentos" y se lee solo.</p>
      <form className="form-factura" onSubmit={guardar} noValidate>
        <Grupo titulo="Documento">
          <div className="ff-campo ancho" role="radiogroup" aria-label="Compra o venta">
            <span>Es una</span>
            <div className="ff-segmento">
              {(['COMPRA', 'VENTA'] as const).map(l => (
                <button type="button" key={l} role="radio" aria-checked={f.libro === l} className={f.libro === l ? 'activo' : ''}
                  onClick={() => setF({ ...f, libro: l })}>{l === 'COMPRA' ? 'Compra' : 'Venta'}</button>))}
            </div>
          </div>
          <label className="ff-campo ancho"><span>Tipo de documento</span>
            <select value={f.tipoDoc} onChange={e => setF({ ...f, tipoDoc: Number(e.target.value) })}>
              {TIPOS_FACTURA.map(([t, n]) => <option key={t} value={t}>{t} · {n}</option>)}</select></label>
          {texto('folio', 'Folio', { ph: 'Ej: 1234' })}
          <label className="ff-campo"><span>Fecha de emisión</span>
            <input type="date" value={f.fechaEmision} onChange={e => setF({ ...f, fechaEmision: e.target.value })} /></label>
        </Grupo>

        <Grupo titulo={f.libro === 'VENTA' ? 'Cliente' : 'Proveedor'}>
          {texto('rutContraparte', `RUT del ${quien}`, { ph: 'Ej: 76.123.456-7', ancho: true })}
          {texto('razonSocial', 'Razón social', { ancho: true })}
        </Grupo>

        <Grupo titulo="Montos">
          {texto('neto', 'Neto', { monto: true })}
          {texto('exento', 'Exento', { monto: true, ph: '0' })}
          {texto('iva', 'IVA', { monto: true, ph: pesos(ivaCalc), ayuda: f.iva.trim() ? undefined : 'Vacío: 19% del neto' })}
          {texto('total', 'Total', { monto: true, ph: pesos(totalCalc), ayuda: f.total.trim() ? undefined : 'Vacío: neto + exento + IVA' })}
        </Grupo>

        <Grupo titulo="Pago">
          {texto('plazoDias', 'Plazo (días)')}
          <div className="ff-campo"><span>Vence</span><output className="ff-dato">{vence || '—'}</output></div>
        </Grupo>

        <div className="ff-pie">
          <p className="ff-total">Total de la factura <strong className="n">{pesos(total)}</strong></p>
          <button className="boton" type="submit">Guardar {f.libro === 'VENTA' ? 'venta' : 'compra'}</button>
        </div>
      </form>
      {avisos.map((a, i) => <p key={i} className="aviso" role="status">{a}</p>)}
    </details>
  );
}
