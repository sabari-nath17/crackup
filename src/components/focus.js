// M9: which component the Components panel has open. Canvas cards set it; the panel reads it.
import { useSyncExternalStore } from 'react'

let open = ''
const listeners = new Set()
export const focusComponent = (id) => {
  if (open === id) return
  open = id
  for (const l of listeners) l()
}
export const useFocusedComponent = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => open,
    () => '',
  )
