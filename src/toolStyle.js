export const initialStyle = (t) => ({
  size:
    {
      pencil: 2,
      marker: 13,
      eraser: 30,
      highlighter: 24,
      brush: 8,
      watercolor: 23,
      crayon: 10,
      airbrush: 24,
      technical: 1,
    }[t] || 3,
  opacity: { pencil: 0.76, marker: 0.72, highlighter: 0.3, watercolor: 0.32, airbrush: 0.2 }[t] || 1,
})
