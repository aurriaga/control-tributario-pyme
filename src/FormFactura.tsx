// Factura escrita a mano (paso 3): para una factura suelta que no viene en el RCV ni en XML.
// La app calcula el IVA (19% del neto) y el total si no se escriben, y revisa lo que falta antes de guardar.
import { useState } from 'react';
import type { Documento } from './nucleo/rcv';
import { documentoFactura, revisarFactura, TIPOS_FACTURA, TASA_IVA, type CamposFactura } from './nucleo/dte';
import { pesos } from './formato';
import { hoyISO } from './descarga';

interface Props { empresa: string; existe: (clave: string) => boolean; onAgregar: (d: Documento) => void }
const num = (s: string) => (s.trim() === '' ? undefined : Math.round(Number(s.replace(/\./g, '').replace(',', '.'))));

export default function FormFactura({ empresa, existe, onAgregar }: Props) {
  const [f, setF] = useState({ libro: 'COMPRA' as 'VENTA' | 'COMPRA', tipoDoc: 33, folio: '', fechaEmision: hoyISO(), rutContraparte: '', razonSocial: '', exento: '', neto: '', iva: '', total: '', plazoDias: '30' });
  const [avisos, setAvisos] = useState<string[]>([]);
  const campos = (): CamposFactura => ({
    libro: f.libro, tipoDoc: f.tipoDoc, folio: num(f.folio) ?? 0, fechaEmision: f.fechaEmision, rutContraparte: f.rutContraparte, razonSocial: f.razonSocial,
    exento: num(f.exento) ?? 0, neto: num(f.neto) ?? 0, iva: num(f.iva), total: num(f.total), plazoDias: num(f.plazoDias), observacion: 'Escrita a mano',
  });
  const neto = num(f.neto) ?? 0, ivaCalc = Math.round(neto * TASA_IVA);

  function guardar() {
    const c = campos(), o = revisarFactura(c);
    if (o.length) { setAvisos(o); return; }
    const d = documentoFactura(c, empresa, 'Factura a mano');
    if (existe(d.clave)) { setAvisos(['Ese documento ya está cargado (mismo RUT, tipo y folio).']); return; }
    onAgregar(d); setAvisos([`Guardada: ${d.razonSocial} folio ${d.folio} por ${pesos(d.total)}.`]);
    setF(x => ({ ...x, folio: '', rutContraparte: '', razonSocial: '', exento: '', neto: '', iva: '', total: '' }));
  }

  const campo = (k: keyof typeof f, ph: string, w = '8em') => (
    <input placeholder={ph} aria-label={ph} value={String(f[k])} style={{ width: w }} onChange={e => setF({ ...f, [k]: e.target.value })} />);
  return (
    <details className="detalle"><summary>Agregar una factura a mano</summary>
      <p className="vacio">Para una factura suelta en papel o PDF que no aparece en el RCV. Si tienes el XML del SII o el PDF, súbelo en "Cargar documentos" y se lee solo.
        Si no escribes el IVA, se calcula como el 19% del neto ({pesos(ivaCalc)}).</p>
      <div className="sug-botones">
        <select value={f.libro} onChange={e => setF({ ...f, libro: e.target.value as 'VENTA' | 'COMPRA' })} aria-label="Compra o venta"><option value="COMPRA">Compra</option><option value="VENTA">Venta</option></select>
        <select value={f.tipoDoc} onChange={e => setF({ ...f, tipoDoc: Number(e.target.value) })} aria-label="Tipo de documento">{TIPOS_FACTURA.map(([t, n]) => <option key={t} value={t}>{t} {n}</option>)}</select>
        {campo('folio', 'Folio', '6em')}
        <input type="date" value={f.fechaEmision} onChange={e => setF({ ...f, fechaEmision: e.target.value })} aria-label="Fecha de emisión" />
        {campo('rutContraparte', f.libro === 'VENTA' ? 'RUT del cliente' : 'RUT del proveedor', '9em')}
        {campo('razonSocial', 'Razón social', '14em')}
        {campo('exento', 'Exento')}{campo('neto', 'Neto')}{campo('iva', 'IVA')}{campo('total', 'Total')}
        {campo('plazoDias', 'Plazo (días)', '6em')}
        <button className="boton" onClick={guardar}>Guardar</button>
      </div>
      {avisos.map((a, i) => <p key={i} className="aviso">{a}</p>)}
    </details>
  );
}
