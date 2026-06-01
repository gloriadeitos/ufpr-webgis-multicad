import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'

const ORTOFOTO_RELEASE_URL = 'https://github.com/gloriadeitos/ufpr-webgis-multicad/releases/download/ortofoto/ORTOFOTO.tif'

// https://vite.dev/config/
export default defineConfig({
  base: process.env.VITE_BASE ?? '/ufpr-webgis-multicad/',
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'ortofoto-proxy',
      configureServer(server) {
        server.middlewares.use('/ortofoto-proxy', async (_req: IncomingMessage, res: ServerResponse) => {
          try {
            const upstream = await fetch(ORTOFOTO_RELEASE_URL)
            if (!upstream.ok || !upstream.body) {
              res.statusCode = upstream.status
              res.end(`Upstream error: ${upstream.status}`)
              return
            }
            res.setHeader('Access-Control-Allow-Origin', '*')
            res.setHeader('Content-Type', 'image/tiff')
            const cl = upstream.headers.get('content-length')
            if (cl) res.setHeader('Content-Length', cl)
            Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]).pipe(res)
          } catch (e) {
            res.statusCode = 500
            res.end(String(e))
          }
        })
      },
    },
  ],
  build: {
    cssMinify: false,
  },
})
