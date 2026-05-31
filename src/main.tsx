import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import geomanCss from '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css?raw'

const geomanStyle = document.createElement('style')
geomanStyle.textContent = geomanCss
document.head.appendChild(geomanStyle)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
