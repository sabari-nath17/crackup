/** A data URL as a Blob, decoded in place. Never fetch a data URL: the
 * production policy has no data: in connect-src, so the fetch is refused. */
export function dataBlob(src) {
  const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(src)
  if (!m) throw new Error('Unsupported image data.')
  const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3])
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: m[1] })
}
