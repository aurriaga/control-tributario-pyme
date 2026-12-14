import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/nunito/400.css'
import '@fontsource/nunito/600.css'
import '@fontsource/nunito/700.css'
import '@fontsource/nunito/800.css'
import './index.css'
import { iniciarAlmacen, pasarASoloLectura } from './almacen'
import { tomarPestana, pidioTomar, type Candados } from './pestana'
import { OtraPestana } from './OtraPestana'
import { aplicarNormativa } from './nucleo/normativa'
import { aplicarNoticias } from './nucleo/noticias'

/** Normativa vigente (UTM y tasas) publicada junto a la app y actualizada cada mes desde el SII; sin conexión quedan los valores incluidos. */
async function cargarNormativa() {
  try {
    const r = await fetch('normativa.json', { cache: 'no-cache', signal: AbortSignal.timeout(4000) })
    if (r.ok) aplicarNormativa(await r.json())
  } catch { /* sin conexión: valores incluidos */ }
  try {
    const r = await fetch('noticias.json', { cache: 'no-cache', signal: AbortSignal.timeout(4000) })
    if (r.ok) aplicarNoticias(await r.json())
  } catch { /* sin conexión: sin noticias */ }
}

/** Muestra el aviso de otra pestaña encima de la app. */
function avisoOtraPestana(enPausa: boolean) {
  const div = document.body.appendChild(document.createElement('div'))
  createRoot(div).render(<OtraPestana enPausa={enPausa} />)
}

// Primero esta pestaña toma el control de los datos (una pestaña a la vez); después se abre el almacén (IndexedDB) y
// se lee la normativa; al final se dibuja la app
async function arrancar() {
  const tomar = pidioTomar()
  const candados = 'locks' in navigator ? (navigator.locks as unknown as Candados) : undefined
  const mia = await tomarPestana(candados, tomar, () => { pasarASoloLectura(); avisoOtraPestana(true) })
  if (!mia) { avisoOtraPestana(false); return }
  if (tomar) await new Promise(ok => setTimeout(ok, 400))   // la otra pestaña termina de guardar
  await Promise.allSettled([iniciarAlmacen(), cargarNormativa()])
  const { default: App } = await import('./App.tsx')
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
void arrancar()
