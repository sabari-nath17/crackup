import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { signal } from './netlify/functions/pad.mjs'
// Exercise the production pairing handler on localhost without cloud credentials.
function localPairing() {
  const entries = new Map()
  const store = {
    getWithMetadata: (key) => entries.get(key),
    delete: (key) => entries.delete(key),
    set(key, data, opts) {
      if (opts.onlyIfNew ? entries.has(key) : entries.get(key)?.etag !== opts.onlyIfMatch)
        return { modified: false }
      entries.set(key, { data, metadata: opts.metadata, etag: opts.metadata.kind })
      return { modified: true }
    },
  }
  function attach(server) {
    server.middlewares.use('/api/pad', async (req, res) => {
      for (const [key, value] of entries) if (value.metadata.expires < Date.now()) entries.delete(key)
      const response = await signal(
        new Request('http://localhost/api/pad', {
          method: req.method,
          headers: req.headers,
          body: req.method === 'PUT' ? req : undefined,
          duplex: 'half',
        }),
        store,
      )
      res.writeHead(response.status, Object.fromEntries(response.headers))
      res.end(Buffer.from(await response.arrayBuffer()))
    })
  }
  return {
    name: 'local-pairing',
    configureServer: attach,
    configurePreviewServer: attach,
  }
}
function offline() {
  return {
    name: 'cache-build',
    apply: 'build',
    enforce: 'post',
    writeBundle({ dir }) {
      const files = fs
        .readdirSync(dir, { recursive: true })
        .filter((f) => f !== 'sw.js' && fs.statSync(path.join(dir, f)).isFile())
        .sort()
      const hash = createHash('sha256')
      for (const f of files) hash.update(f).update(fs.readFileSync(path.join(dir, f)))
      const source = fs.readFileSync('service-worker.js', 'utf8')
      const id = 'crackup-shell-' + hash.update(source).digest('hex').slice(0, 16)
      fs.writeFileSync(
        path.join(dir, 'sw.js'),
        source
          .replace('__FILES__', JSON.stringify(files.map((f) => '/' + f.replaceAll('\\\\', '/'))))
          .replace('__VERSION__', JSON.stringify(id)),
      )
    },
  }
}

// Provide the open icon library by weight. Load the paths only when a picker opens.
function symbols() {
  const root = 'node_modules/@phosphor-icons/core/'
  const sets = {}
  for (const weight of ['regular', 'bold', 'fill', 'thin', 'light']) {
    const dir = root + 'assets/' + weight
    sets['symbols-' + weight + '.json'] = JSON.stringify(
      Object.fromEntries(
        fs
          .readdirSync(dir)
          .filter((f) => f.endsWith('.svg'))
          .map((file) => {
            const svg = fs.readFileSync(path.join(dir, file), 'utf8')
            return [
              file.replace(new RegExp('(-' + weight + ')?\\.svg$'), ''),
              [...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]).join(' '),
            ]
          }),
      ),
    )
  }
  for (const variant of ['outline', 'filled']) {
    const source = JSON.parse(
      fs.readFileSync('node_modules/@tabler/icons/tabler-nodes-' + variant + '.json', 'utf8'),
    )
    sets['symbols-tabler-' + variant + '.json'] = JSON.stringify(
      Object.fromEntries(Object.entries(source).map(([k, nodes]) => [k, nodes.map((n) => n[1].d).join(' ')])),
    )
  }
  sets['tabler-license.txt'] = fs.readFileSync('node_modules/@tabler/icons/LICENSE', 'utf8')
  sets['phosphor-license.txt'] = fs.readFileSync(root + 'LICENSE', 'utf8')
  return {
    name: 'symbols',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const id = req.url.slice(1)
        if (!Object.hasOwn(sets, id)) return next()
        res.setHeader('Content-Type', id.endsWith('.json') ? 'application/json' : 'text/plain')
        res.end(sets[id])
      })
    },
    generateBundle() {
      for (const [fileName, source] of Object.entries(sets))
        this.emitFile({ type: 'asset', fileName, source })
    },
  }
}
export default defineConfig({
  plugins: [react(), symbols(), offline(), localPairing()],
  // Keep the stable runtime cacheable when the editable catalog changes.
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: 'react', test: /\/node_modules\/(react|react-dom|scheduler)\// }] },
      },
    },
  },
})
