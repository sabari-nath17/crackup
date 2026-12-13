// Sample a blank tab in the same browser and profile before loading the app.
// Device power policy can halve the animation cadence, even for an empty page.
export async function idleClock(page) {
  const interval = await page.evaluate(async () => {
    const tick = () => new Promise(requestAnimationFrame)
    let last = await tick()
    const times = []
    for (let i = 0; i < 31; i++) {
      const now = await tick()
      times.push(now - last)
      last = now
    }
    return times.sort((a, b) => a - b)[15]
  })
  console.log('Blank page median', interval.toFixed(1), 'ms')
  return interval
}
