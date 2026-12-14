# Control Tributario Pyme

Aplicación web para el control tributario y contable de una pyme chilena: lee los archivos que ya se descargan del SII
y del banco, los cuadra entre sí y arma la información del mes. Es la versión web de un sistema que nació como libro
de Excel con macros.

**Privacidad:** los archivos se procesan en tu navegador. Nada se sube a un servidor.

## Qué hace hoy

La app se recorre con el **menú de arriba, ordenado por áreas** como los ERP: Inicio, Documentos (Cargar documentos, Por clasificar,
Compras y ventas, Gastos con boleta), Cobrar y pagar, Banco, Impuestos (IVA y F29, Noticias del SII), Contabilidad y Personal.
El Inicio parte con **"Así está la empresa hoy"** (saldo del banco según la última cartola, banco de los últimos 7 días, lo que vence hoy o está atrasado por cobrar y por pagar, IVA del mes hasta hoy y lo que espera revisión) y "¿Qué quieres hacer hoy?" (subir documentos del día, cuadrar el banco, preparar el F29). Resumen del año y los respaldos están arriba a la derecha.

**Multiempresa**: arriba del menú se elige la empresa o se agrega otra; cada una guarda sus documentos, banco, reglas y
contabilidad por separado, y abrir el respaldo de otra empresa la agrega sin tocar las demás. Si cargas un archivo de otra empresa registrada, la app
ofrece cargarlo en esa. Los datos se guardan en IndexedDB del navegador (alcanza para muchas empresas).

- **Lector de documentos**: arrastra cualquier archivo (CSV, Excel, PDF, fotos o PDF escaneados con OCR) y la app
  reconoce qué es por su contenido: RCV de compras o ventas, cartolas (y su banco), F29, F22, carpeta tributaria,
  libros de remuneraciones, boletas de honorarios y Libro Diario. No carga documentos de otra empresa.
- Carga el Registro de Compras y Ventas del SII (CSV o Excel): omite duplicados y avisa si falta el período.
- Lee el **F29** en PDF, lo cuadra al peso contra el RCV (débito, crédito y base del PPM) y arma el **borrador del F29**
  del mes con el remanente anterior reajustado por UTM y el PPM.
- Lee **cartolas** de distintos bancos y formatos, revisa que los saldos cuadren y **cruza cada movimiento con las
  facturas** que paga o cobra (RUT o nombre en la glosa y monto exacto); lo que no tiene factura se clasifica y la app
  aprende la regla. Cada movimiento se puede clasificar con una clasificación del banco, directo a una cuenta del plan
  (o a una cuenta nueva creada ahí mismo) o asociarlo a mano a una o varias facturas.
- Lee los **libros de remuneraciones** y el **informe de boletas de honorarios** del SII: controla cada fila, calcula el
  aporte del empleador con el pago a PREVIRED y completa el impuesto único y la retención en el borrador del F29.
- **Contabilidad automática**: arma el Libro Diario con todo lo cargado (ventas, compras, sueldos, honorarios, F29 y
  banco), más la apertura y los asientos manuales; muestra el Mayor, el Balance de 8 columnas, el Estado de resultados
  y los controles, aprende la categoría de gasto de cada proveedor y se descarga en Excel.
- **Panel del mes** con lo cargado y lo que falta, y los **17 controles** automáticos; se puede **anular** un documento que
  no existe en el SII, **descargar todo en Excel** y **guardar o abrir un respaldo** para llevar el trabajo a otro computador.
- **Por clasificar**: junta lo que la app no pudo decidir sola (sugerencias para confirmar, movimientos del banco,
  proveedores sin categoría y documentos con observaciones). La app **sugiere** la categoría de cada proveedor por su
  nombre o por proveedores parecidos ya clasificados, y qué es cada movimiento del banco por su glosa o su RUT.
- **Reglas** que se aprenden al clasificar: por glosa igual, por glosa que contiene unas palabras o por RUT; se pueden
  editar, desactivar o borrar en Banco > Reglas aprendidas.
- **Riffo Junior, asistente contable** (botón abajo a la derecha): arma **asientos** a partir de una frase ("compré un
  notebook en 800.000 neto con transferencia"), con el cálculo del IVA, la glosa, el criterio y los supuestos, y los agrega
  como asiento manual con tu confirmación; dice qué cambió en la **normativa**; responde "¿cómo hago…?" con la ayuda de la app, dice qué falta en el mes y
  revisa la empresa (17 controles e integridad de los datos: repetidos, cruces rotos, reglas borradas, pagos sin respaldo,
  apertura faltante); lo que se puede corregir solo tiene un botón y pide confirmación. No usa servicios externos.
- **Buscador de Riffo Junior**: busca en tus facturas, boletas, movimientos del banco, F29 y lo subido por nombre, RUT,
  folio o monto, y entiende frases como "pagos sobre 500 lucas este mes", "¿qué vence esta semana?" o "movimientos sin
  clasificar" (contraparte, período, rango de monto y estado). Responde con el total y el detalle, y lleva a la sección
  donde se corrige. Todo se busca en el navegador; nada sale del aparato.
- **Seguridad y privacidad**: el código del lector de fotos se sirve desde el propio sitio, la página trae una política de
  seguridad del contenido (solo corre código del sitio), la clave del modo IA queda solo en memoria salvo que se marque
  "Recordar", hay un botón para borrar todo lo de este aparato y un aviso de **Privacidad y términos de uso** (Ley 19.628
  y Ley 21.719).
- **Factura a mano ordenada**: el formulario va en cuatro grupos (Documento, Proveedor o cliente, Montos y Pago), con el
  nombre de cada campo arriba y el total a la vista.
- **Boletas con categoría sugerida**: al subir la foto de una boleta, Riffo Junior propone la categoría de gasto y dice por
  qué; las seguras se confirman de una vez y las dudosas quedan para revisar. Nada entra a los libros sin confirmar.
- **Datos que no chocan**: solo una pestaña edita a la vez (las demás muestran un aviso), la app espera a terminar de
  guardar antes de recargar, cada grupo de datos se guarda solo cuando cambia y la tasa de mora queda por empresa y entra
  al respaldo. Los datos llevan número de versión y se ponen al día solos al abrir la app.
- **Noticias del SII**: circulares y resoluciones de sii.cl (se leen cada semana), con un resumen de Riffo Junior hecho
  con el texto oficial de cada una y el enlace al documento.
- **Preguntas tributarias con cálculo** en Riffo Junior: Primera Categoría por régimen y año (con la tasa y su fuente),
  crédito para los dueños, IVA, PPM y retención de honorarios.
- **Normativa actualizada**: `public/normativa.json` (UTM, IVA, retención de honorarios, PPM mínimo, vidas útiles y
  novedades) se actualiza solo cada mes con la UTM publicada en sii.cl (GitHub Actions, `robot/actualizar-normativa.ts`).
- **¿Cómo funciona?**: un recorrido guiado que marca cada parte de la pantalla y la explica en palabras simples.
- **Subir documentos del día**: en Cargar documentos, "Sacar foto" abre la cámara del celular. Las boletas y facturas
  sueltas (foto, PDF o XML) no entran directo a los libros: esperan en **"Revisar lo subido"**, donde se corrige la fecha,
  el total, la categoría y el medio de pago (o el plazo de la factura), se ven las observaciones y lo ya cargado, y se pasan
  a los libros o se descartan. La bandeja se guarda y va en el respaldo. El celular y el computador no se sincronizan:
  cada navegador guarda lo suyo.
- **Conciliación bancaria** (Banco): el libro (facturas pagadas o cobradas, F29, gastos con boleta y partidas a mano)
  contra la cartola por **hoy, ayer, últimos 7 días o un mes**, y por cuenta: conciliado, en tránsito, cargos y abonos no
  registrados, posibles duplicados y el saldo conciliado, con tolerancia de días y descarga en CSV. Si todavía no se descarga
  la cartola del día, los movimientos se **anotan a mano**; al cargar la cartola, los anotados con la misma fecha y monto se
  reemplazan solos y conservan lo ya clasificado.
- **Cobrar y pagar**: cartera por cobrar y por pagar con vencimiento, días de atraso, tramos de antigüedad, vista por
  cliente o proveedor, plazo editable y aviso de la **Ley 21.131** (pago a 30 días; fuente: bcn.cl, idNorma 1127890).
- **Facturas sueltas**: el lector carga el **XML del SII** (EnvioDTE, una o varias facturas, notas de crédito y débito) y el
  **PDF** de una factura; también se puede escribir a mano en Compras y ventas (el IVA se calcula si falta y se revisa antes de guardar).
- **Gastos con boleta**: boletas, vouchers y tickets leídos de una **foto** (OCR: fecha, comercio, RUT, total y medio de
  pago) o escritos a mano, con categoría de gasto; entran a la contabilidad (efectivo desde caja, el resto se calza con el
  banco en la conciliación).
- **F22**: el lector lee la declaración anual de renta en PDF (año tributario, folio, códigos con su glosa) y la app cruza
  los PPM de los F29 del año comercial (código 062) con la línea de PPM del F22 (en IVA y F29).
- **Resumen del año**: ventas, compras, IVA, mes a mes, principales clientes y proveedores, el resultado contable en
  cascada (de las ventas al resultado) y alertas; se descarga en PDF o Excel.

## Robot contable

Para llevar la contabilidad desde la línea de comandos, por ejemplo con un agente que pregunta lo dudoso:

```bash
npm run robot -- revisar  --carpeta <documentos> --memoria <memoria.json> --salida <carpeta> [--rut 77.777.777-7 --nombre "Empresa"]
npm run robot -- aprender --memoria <memoria.json> --decision '{"tipo":"proveedor","rut":"79.000.001-3","categoria":"Arriendos"}'
npm run robot -- memoria  --memoria <memoria.json>
```

`revisar` lee todos los documentos de la carpeta (RCV, cartolas, F29, F22, facturas en XML o PDF, boletas en XML,
PDF o foto, remuneraciones y honorarios), aplica la **memoria contable** (lo que ya se decidió), arma la
contabilidad y deja `informe.md`, `dudas.json` y `respaldo_app.json` (se abre en la app con "Abrir respaldo").
`aprender` guarda cada respuesta: reglas por glosa o RUT, clasificaciones, cruces, categorías de proveedores y
documentos anulados. La memoria y los documentos quedan en las carpetas que indiques; no van al repositorio.

El avance de la migración está en [PLAN.md](PLAN.md).

## Desarrollo

```bash
npm install
npm run dev        # http://localhost:5173
npx vitest run     # pruebas con datos ficticios (pruebas/datos)
npm run build
```
