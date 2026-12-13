// Pointer Events report contact *diameters* in CSS pixels. The default
// 1 × 1 contact carries no size information. Keep ordinary fingers eligible.
export function broadContact(event) {
  const { width = 1, height = 1 } = event.nativeEvent ?? event
  return Math.max(width, height) >= 48 || Math.min(width, height) >= 36
}

const degrees = 180 / Math.PI

// Pointer Events 3, §4.1.5. React can omit the two angles even when the
// underlying event exposes them. At grazing incidence a cardinal axis has
// exactly zero tilt on the other axis, despite floating point trig residuals.
function axisTilt(component, slope) {
  return Math.abs(component) < 1e-12 ? 0 : Math.atan2(component, slope) * degrees
}

export function penReading(event, source = event) {
  const native = event.nativeEvent ?? event
  const parent = source.nativeEvent ?? source
  function read(key, fallback) {
    const value = event[key] ?? native[key]
    if (Number.isFinite(value)) return value
    const inherited = source[key] ?? parent[key]
    return Number.isFinite(inherited) ? inherited : fallback
  }
  // Inherit orientation only if the sample has none. Mixing a new altitude
  // with the dispatched event's projected tilt gives the wrong nib direction.
  const hasOrientation =
    Number.isFinite(native.tiltX) || Number.isFinite(native.tiltY) || Number.isFinite(native.altitudeAngle)
  const orientation =
    hasOrientation && source !== event
      ? (key, fallback) => (Number.isFinite(native[key]) ? native[key] : fallback)
      : read
  let tiltX = orientation('tiltX', 0)
  let tiltY = orientation('tiltY', 0)
  const altitude = orientation('altitudeAngle')
  if (!tiltX && !tiltY && altitude >= 0 && altitude < Math.PI / 2) {
    const azimuth = read('azimuthAngle', 0)
    const slope = Math.tan(altitude)
    tiltX = axisTilt(Math.cos(azimuth), slope)
    tiltY = axisTilt(Math.sin(azimuth), slope)
  }
  const twist = read('twist', 0)
  return {
    pressure: Math.max(0, Math.min(1, read('pressure', 0.5))),
    tiltX: Math.max(-90, Math.min(90, tiltX)),
    tiltY: Math.max(-90, Math.min(90, tiltY)),
    twist: ((twist % 360) + 360) % 360,
  }
}
