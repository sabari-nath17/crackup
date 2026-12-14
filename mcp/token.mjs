// Per-project token: `<project>.token` next to the project, owner-readable only.
import { randomBytes } from 'node:crypto'
import { writeFile, access } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tokenPathFor } from './server.mjs'

export async function makeToken(projectPath, { rotate = false } = {}) {
  const file = tokenPathFor(resolve(projectPath))
  const exists = await access(file).then(() => true, () => false)
  if (exists && !rotate) throw new Error(`A token already exists at ${file}. Pass --rotate to replace it.`)
  const token = randomBytes(32).toString('base64url')
  await writeFile(file, token + '\n', { mode: 0o600 })
  return { file, token }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const path = args.find((a) => !a.startsWith('--'))
  if (!path) {
    console.error('Usage: node mcp/token.mjs <project.crackup> [--rotate]')
    process.exit(2)
  }
  makeToken(path, { rotate: args.includes('--rotate') }).then(
    ({ file, token }) => {
      console.log(`Token file: ${file}\nToken: ${token}\nSet CRACKUP_TOKEN to it, or pass it as the \`token\` argument of every tool.`)
    },
    (e) => {
      console.error(e.message)
      process.exit(1)
    },
  )
}
