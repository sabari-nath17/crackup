#!/usr/bin/env node
// CLI wrapper for Crackup MCP server

import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

function printUsage() {
  console.log('Crackup MCP Server')
  console.log('')
  console.log('Usage:')
  console.log('  crackup-mcp <project.crackup>  Start server for a project')
  console.log('  crackup-mcp token <project.crackup>  Generate auth token')
  console.log('')
  console.log('Example:')
  console.log('  crackup-mcp token ./my-project.crackup')
  console.log('  crackup-mcp ./my-project.crackup')
  console.log('')
  console.log('The server runs on stdio (JSON-RPC 2.0) and requires Node 26+.')
  console.log('A .token file must exist in the same directory as the project.')
}

async function main() {
  const args = process.argv.slice(2)

  if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
    printUsage()
    process.exit(0)
  }

  if (args[0] === 'token') {
    if (args.length < 2) {
      console.error('Error: Project path required')
      console.error('Usage: crackup-mcp token <project.crackup>')
      process.exit(1)
    }

    const tokenScript = resolve(__dirname, 'token.mjs')
    const projectPath = resolve(args[1])

    const child = spawn('node', [tokenScript, projectPath], {
      stdio: 'inherit',
    })

    child.on('exit', (code) => {
      process.exit(code || 0)
    })

    return
  }

  // Start server
  const projectPath = resolve(args[0])
  const serverScript = resolve(__dirname, 'server.mjs')

  const child = spawn('node', [serverScript, projectPath], {
    stdio: 'inherit',
  })

  child.on('exit', (code) => {
    process.exit(code || 0)
  })
}

main().catch((error) => {
  console.error('Error:', error.message)
  process.exit(1)
})
