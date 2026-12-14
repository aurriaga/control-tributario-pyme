// Aviso de privacidad y términos de uso. La app no tiene servidor: todo lo que el usuario carga queda en su navegador.
// Texto de orientación preparado para la app; no reemplaza la revisión de un abogado.
export const ACTUALIZADO = '14-12-2026';

export function Privacidad({ onBorrarTodo }: { onBorrarTodo?: () => void }) {
  return (
    <section className="tarjeta legal">
      <h2>Privacidad y términos de uso</h2>
      <p className="vacio">Actualizado el {ACTUALIZADO}.</p>

      <h3>Dónde quedan tus datos</h3>
      <p>Todo lo que cargas en Control Tributario (documentos, cartolas, boletas, fotos, libros de remuneraciones, reglas y respaldos)
        se guarda solo en el navegador de este aparato. La app no tiene servidor ni cuentas de usuario: su autor no recibe, no ve y no
        guarda tus datos. Si borras los datos del navegador, se pierden, así que guarda respaldos con "Guardar respaldo".</p>

      <h3>Qué se conecta a internet</h3>
      <ul>
        <li><b>El sitio:</b> lo aloja GitHub Pages. Como cualquier sitio, GitHub recibe datos técnicos de la visita, como la dirección IP y el navegador, según su propia política de privacidad.</li>
        <li><b>El lector de fotos:</b> la primera vez descarga el modelo de idioma español desde jsDelivr, un servicio público de archivos. La foto se lee en tu aparato y no se envía.</li>
        <li><b>El modo IA de Riffo Junior</b>, solo si lo activas con tu propia clave de Anthropic: se envía tu pregunta y el resumen público que arma la app, nunca los datos de la empresa. Ese uso se rige por las condiciones de tu cuenta de Anthropic.</li>
      </ul>
      <p>La app no usa cookies de seguimiento, publicidad ni herramientas de analítica.</p>

      <h3>Datos de otras personas</h3>
      <p>Si cargas datos de trabajadores, clientes o proveedores que son personas naturales (por ejemplo RUT, sueldos o montos), tú o tu
        empresa deciden para qué se usan y deben cuidarlos según la Ley 19.628 y la Ley 21.719 de protección de datos personales. Usa la app
        en un aparato propio y con bloqueo, y borra los datos si el aparato es compartido.</p>

      <h3>Tus derechos</h3>
      <p>Como nada sale de tu aparato, puedes ver, corregir, descargar o borrar tus datos tú mismo en cualquier momento.</p>
      {onBorrarTodo && <p><button className="boton secundario peligro" onClick={onBorrarTodo}>Borrar todo de este aparato</button></p>}

      <h3>Términos de uso</h3>
      <ul>
        <li>Control Tributario es una herramienta de apoyo, gratuita y entregada tal como está. No reemplaza la asesoría de un contador o de un abogado, ni las instrucciones del Servicio de Impuestos Internos.</li>
        <li>Los cálculos, sugerencias, asientos y respuestas de Riffo Junior, con o sin IA, pueden tener errores o quedar desactualizados. Revísalos con el SII (sii.cl) antes de declarar o pagar.</li>
        <li>Las declaraciones (F29, F22, declaraciones juradas) y su contenido son responsabilidad de quien las presenta.</li>
        <li>En la medida que la ley lo permita, el autor no responde por pérdidas de datos, multas, intereses ni diferencias de impuestos que resulten del uso de la app.</li>
        <li>No es un servicio oficial del SII ni está relacionado con él.</li>
        <li>No uses la app para fines ilícitos ni intentes dañar el sitio.</li>
        <li>Estos términos pueden cambiar; la fecha de arriba indica la última versión.</li>
      </ul>
    </section>
  );
}
