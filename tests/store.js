export function memoryStore() {
  const entries = new Map()
  let seq = 0
  return {
    async getWithMetadata(key) {
      return entries.get(key)
    },
    async set(key, data, opts) {
      if (opts.onlyIfNew ? entries.has(key) : entries.get(key)?.etag !== opts.onlyIfMatch)
        return { modified: false }
      const etag = 'r' + ++seq
      entries.set(key, { data, etag })
      return { modified: true, etag }
    },
  }
}
