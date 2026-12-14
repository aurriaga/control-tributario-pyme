// Estado del día en Inicio: cómo está la empresa hoy según lo cargado (banco, conciliación de la semana, vencimientos,
// IVA del mes y lo que espera revisión). Cada cuadro lleva a la pantalla donde se resuelve.
import type { EstadoDia } from './nucleo/estadoDia';
import type { Vista } from './App';
import { pesos } from './formato';
import { fechaCorta } from './descarga';
import { sumarDias } from './nucleo/estadoDia';
import { fechaEnPalabras, rangoEnPalabras } from './nucleo/observado';

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaLarga = (iso: string) => { const d = new Date(`${iso}T12:00:00`); return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`; };

export default function PanelEstadoDia({ e, onIr }: { e: EstadoDia; onIr: (v: Vista) => void }) {
  const sinCartola = e.diasSinCartola === null ? 'Todavía no hay cartola cargada.'
    : e.diasSinCartola <= 1 ? `Según la cartola del ${fechaCorta(e.banco?.fecha ?? '')}.`
    : `La última cartola es de hace ${e.diasSinCartola} días: sube la de hoy o anota los movimientos a mano.`;
  const pendientes = e.bandeja + e.boletasSinCategoria;
  return (
    <section className="estado-dia" aria-labelledby="estado-titulo">
      <h2 id="estado-titulo">Así está la empresa hoy, {fechaLarga(e.hoy)}</h2>
      <p className="observado">
        <b>Período observado:</b> IVA y documentos {rangoEnPalabras(`${e.iva.mes}-01`, e.hoy)}; banco {rangoEnPalabras(sumarDias(e.hoy, -6), e.hoy)}.
        {e.ultimoDato ? ` Último dato cargado: ${fechaEnPalabras(e.ultimoDato)}.` : ' Todavía no hay datos con fecha.'}
      </p>
      <div className="estado-cuadros">
        <button onClick={() => onIr('banco')}>
          <span>Saldo en el banco</span>
          <b>{e.banco ? pesos(e.banco.saldo) : '—'}</b>
          <small className={e.diasSinCartola !== null && e.diasSinCartola <= 1 ? '' : 'alerta'}>{sinCartola}</small>
        </button>
        <button onClick={() => onIr('banco')}>
          <span>Banco de los últimos 7 días</span>
          <b className={e.semana.porRevisar ? 'ambar' : 'verde'}>{e.semana.porRevisar ? `${e.semana.porRevisar} por revisar` : 'Cuadrado'}</b>
          <small>{e.semana.conciliados} conciliados{e.semana.enTransito ? `, ${e.semana.enTransito} en tránsito` : ''}.</small>
        </button>
        <button onClick={() => onIr('cartera')}>
          <span>Por cobrar</span>
          <b className={e.cobrar.atrasado ? 'rojo' : ''}>{pesos(e.cobrar.venceHoy)} <i>vence hoy</i></b>
          <small className={e.cobrar.atrasado ? 'alerta' : ''}>{e.cobrar.atrasado ? `${pesos(e.cobrar.atrasado)} atrasado en ${e.cobrar.nAtrasadas} ${e.cobrar.nAtrasadas === 1 ? 'factura' : 'facturas'}.` : 'Nada atrasado.'}</small>
        </button>
        <button onClick={() => onIr('cartera')}>
          <span>Por pagar</span>
          <b className={e.pagar.atrasado ? 'rojo' : ''}>{pesos(e.pagar.venceHoy)} <i>vence hoy</i></b>
          <small className={e.pagar.atrasado ? 'alerta' : ''}>{e.pagar.atrasado ? `${pesos(e.pagar.atrasado)} atrasado en ${e.pagar.nAtrasadas} ${e.pagar.nAtrasadas === 1 ? 'factura' : 'facturas'}.` : 'Nada atrasado.'}</small>
        </button>
        <button onClick={() => onIr('iva')}>
          <span>IVA del mes hasta hoy</span>
          <b>{pesos(Math.abs(e.iva.neto))} <i>{e.iva.neto >= 0 ? 'a pagar' : 'de remanente'}</i></b>
          <small>Débito {pesos(e.iva.debito)} menos crédito {pesos(e.iva.credito)}, con lo cargado. El F29 sale del registro de compras y ventas del mes completo.</small>
        </button>
        <button onClick={() => onIr(e.bandeja ? 'cargar' : 'gastos')}>
          <span>Por revisar</span>
          <b className={pendientes ? 'ambar' : 'verde'}>{pendientes ? `${pendientes} ${pendientes === 1 ? 'documento' : 'documentos'}` : 'Nada'}</b>
          <small>{[e.bandeja && `${e.bandeja} en la bandeja de lo subido`, e.boletasSinCategoria && `${e.boletasSinCategoria} ${e.boletasSinCategoria === 1 ? 'boleta' : 'boletas'} sin categoría`].filter(Boolean).join(', ') || 'Todo lo subido está en los libros.'}</small>
        </button>
      </div>
    </section>
  );
}
