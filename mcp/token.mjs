#!/usr/bin/env node
// Generate a secure per-project token for MCP authentication

import { randomBytes } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'

function generateToken() {
  // Generate a 32-byte (256-bit) secure random token
  const bytes = randomBytes(32)
  return bytes.toString('base64url') // URL-safe base64
}

async function main() {
  const projectPath = process.argv[2]

  if (!projectPath) {
    console.error('Usage: node token.mjs <path-to-project.crackup>')
    console.error('Generates a .token file in the same directory as the project')
    process.exit(1)
  }

  const resolvedPath = resolve(projectPath)
  const dir = dirname(resolvedPath)
  const tokenPath = resolve(dir, '.token')

  const token = generateToken()

  await writeFile(tokenPath, token)

  console.log('Token generated successfully!')
  console.log('Token file:', tokenPath)
  console.log('Token:', token)
  console.log('')
  console.log('Store this token securely. It grants full access to this project via MCP.')
  console.log('Set it as an environment variable or pass it with every MCP request.')
  console.log('')
  console.log('Example usage:')
  console.log(`  export CRACKUP_TOKEN="${token}"`)
  console.log('  # Then use the token in MCP tool calls')
}

main().catch((error) => {
  console.error('Error generating token:', error.message)
  process.exit(1)
})
