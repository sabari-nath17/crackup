import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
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
  plugins: [react(), symbols(), offline()],
  // Keep the stable runtime cacheable when the editable catalog changes.
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: 'react', test: /\/node_modules\/(react|react-dom|scheduler)\// }] },
      },
    },
  },
})
