import { usarEnEstaPestana } from './pestana';

/** Aviso cuando la app está abierta en otra pestaña: para que los datos no se pisen, se edita en una a la vez. */
export function OtraPestana({ enPausa }: { enPausa: boolean }) {
  return (
    <div className="otra-pestana" role="alertdialog" aria-labelledby="otra-pestana-titulo">
      <div className="tarjeta">
        <h2 id="otra-pestana-titulo">{enPausa ? 'Esta pestaña quedó en pausa' : 'Control Tributario ya está abierto en otra pestaña'}</h2>
        <p>{enPausa
          ? 'Abriste la app en otra pestaña. Para que los datos no se pisen, esta dejó de guardar. Lo que hiciste hasta ahora quedó guardado.'
          : 'Para que los datos no se pisen, la app se usa en una pestaña a la vez. Puedes volver a la otra pestaña o seguir aquí.'}</p>
        <button className="boton" onClick={usarEnEstaPestana}>Usar en esta pestaña</button>
      </div>
    </div>
  );
}
