#!/usr/bin/env node
// crackup-mcp <project>           start the stdio server
// crackup-mcp token <project>     create the per-project token (--rotate to replace)
import { spawn } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
if (!args.length || args[0] === '--help' || args[0] === '-h') {
  console.log('Usage:\n  crackup-mcp <project.crackup | handover.zip>\n  crackup-mcp token <project> [--rotate]')
  process.exit(0)
}
const [script, rest] = args[0] === 'token' ? ['token.mjs', args.slice(1)] : ['server.mjs', args]
const child = spawn(process.execPath, [resolve(here, script), ...rest], { stdio: 'inherit' })
child.on('exit', (code) => process.exit(code ?? 1))
