// M9: the sandbox message protocol, shared by the host and its tests. Plain data
// only; the runtime (public/sandbox/runtime.html) repeats these checks on its side.
export const PROTOCOL = 1
const plain = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype

export type FrameMessage =
  | { type: 'READY' }
  | { type: 'RENDERED'; registryId: string; state: string }
  | { type: 'MOTION_DONE'; id: number }
  | { type: 'PROOF'; reached: Record<string, boolean> }
  | { type: 'ERROR'; message: string }

/** A frame → host message that is well formed, for this frame's token. Anything else is null. */
export function acceptMessage(data: unknown, token: string): FrameMessage | null {
  if (!plain(data) || data.v !== PROTOCOL || data.token !== token || typeof data.type !== 'string') return null
  switch (data.type) {
    case 'READY':
      return Number.isInteger(data.components) ? { type: 'READY' } : null
    case 'RENDERED':
      return typeof data.registryId === 'string' && typeof data.state === 'string'
        ? { type: 'RENDERED', registryId: data.registryId.slice(0, 64), state: data.state.slice(0, 32) }
        : null
    case 'MOTION_DONE':
      return Number.isInteger(data.id) ? { type: 'MOTION_DONE', id: data.id as number } : null
    case 'PROOF':
      return plain(data.reached) && Object.values(data.reached).every((v) => typeof v === 'boolean')
        ? { type: 'PROOF', reached: data.reached as Record<string, boolean> }
        : null
    case 'ERROR':
      return { type: 'ERROR', message: String(data.message).slice(0, 200) }
    default:
      return null
  }
}
/** Every probe failed and the frame's origin is opaque. */
export const isolated = (r: Record<string, boolean> | null) =>
  !!r && r.originIsOpaque === true && Object.entries(r).every(([k, v]) => k === 'originIsOpaque' || v === false)
