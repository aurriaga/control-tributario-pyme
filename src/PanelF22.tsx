// Lectura del F22 (paso 5): la declaración anual de renta leída de su PDF, con sus códigos y el cruce de los PPM
// pagados en los F29 del año comercial (código 062) contra la línea de PPM del F22.
// La app no interpreta cada código del F22: muestra lo que trae el formulario con su glosa.
import { useMemo, useState } from 'react';
import type { F29 } from './nucleo/f29';
import { compararPPM, f22PorAnio, type F22 } from './nucleo/f22';
import { pesos } from './formato';

interface Props { f22s: F22[]; f29s: F29[]; onBorrar: (f: F22) => void }

export default function PanelF22({ f22s, f29s, onBorrar }: Props) {
  const vigentes = useMemo(() => f22PorAnio(f22s), [f22s]);
  const [at, setAt] = useState(vigentes[0]?.anioTributario ?? '');
  const f = vigentes.find(x => x.anioTributario === at) ?? vigentes[0];
  if (!f) return null;
  const ppm = compararPPM(f, f29s);
  return (
    <section className="libros f22">
      <h2>Renta anual (F22)</h2>
      <div className="borrador-cab">
        <select value={f.anioTributario} onChange={e => setAt(e.target.value)} aria-label="Año tributario">
          {vigentes.map(x => <option key={x.anioTributario} value={x.anioTributario}>Año tributario {x.anioTributario}</option>)}</select>
        <span className="vacio">Folio {f.folio || '—'} · {f.tipo || 'tipo no indicado'} · presentado {f.fechaPresentacion || '—'}{f.rut ? ` · RUT ${f.rut}` : ''}</span>
      </div>
      <p className="vacio">El año tributario {f.anioTributario} corresponde a lo ocurrido en el año comercial {ppm.anioComercial}.</p>
      <div className="borrador">
        <div className="borrador-cab"><h3>PPM del año: F29 contra F22</h3></div>
        <p>Los F29 cargados de {ppm.anioComercial} ({ppm.meses} de 12 meses) suman <b>{pesos(ppm.ppmF29)}</b> de PPM (código 062).{' '}
          {ppm.linea ? <>El F22 trae <b>{pesos(ppm.linea.valor)}</b> en "{ppm.linea.glosa}" (código {ppm.linea.codigo}).{' '}
            {ppm.diferencia === 0 ? 'Cuadran.' : `Diferencia de ${pesos(ppm.diferencia ?? 0)}${ppm.meses < 12 ? '; faltan F29 del año por cargar.' : '; revisa si hubo PPM voluntarios o reajustes.'}`}</>
            : 'No encontré en el F22 una línea con la glosa de pagos provisionales para compararla.'}</p>
        <p className="vacio">Los PPM se imputan reajustados en el F22, así que una diferencia pequeña puede ser el reajuste (confianza media; revisa el detalle en el F22).</p>
      </div>
      <details className="detalle"><summary>Ver los {f.lineas.length} códigos leídos</summary>
        <div className="desliza"><table>
          <thead><tr><th>Código</th><th>Glosa</th><th className="n">Valor</th></tr></thead>
          <tbody>{f.lineas.map(l => <tr key={l.codigo}><td>{l.codigo}</td><td>{l.glosa}</td><td className="n">{pesos(l.valor)}</td></tr>)}</tbody>
        </table></div>
      </details>
      <button className="enlace peligro" onClick={() => { if (confirm(`¿Quitar el F22 del año tributario ${f.anioTributario}?`)) onBorrar(f); }}>Quitar este F22</button>
    </section>
  );
}
