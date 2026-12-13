import { uid, box } from './model.js'

export function autoTemplate(first) {
  const ratio = Math.min(2.5, Math.max(0.4, first.width / first.height))
  return {
    name: 'Match first image',
    w: Math.round(640 * Math.min(1, ratio)),
    h: Math.round(640 / Math.max(1, ratio)),
    radius: 18,
    kind: 'plain',
  }
}

export function imageGrid(images, template, columns, gap, padding, center, existing) {
  const { w, h, name, kind } = template
  const width = Math.min(columns, images.length) * (w + gap) - gap
  const height = Math.ceil(images.length / columns) * (h + gap) - gap
  let left = center.x - width / 2,
    top = center.y - height / 2
  if (existing.length) {
    const b = box(existing)
    if (
      left < b.x + b.w + gap &&
      left + width + gap > b.x &&
      top < b.y + b.h + gap &&
      top + height + gap > b.y
    ) {
      left = b.x + b.w + gap
      top = b.y
    }
  }
  const inset = (Math.min(w, h) * padding) / 100
  return images.flatMap((image, i) => {
    const x = left + (i % columns) * (w + gap)
    const y = top + Math.floor(i / columns) * (h + gap)
    const scale = Math.min((w - 2 * inset) / image.width, (h - 2 * inset) / image.height)
    const iw = image.width * scale,
      ih = image.height * scale
    const label = image.name.replace(/\.[^.]+$/, '') || 'Image ' + (i + 1)
    return [
      {
        type: 'frame',
        id: uid(),
        name: label,
        device: name,
        kind,
        x,
        y,
        w,
        h,
        radius: template.radius || 0,
        fill: '#ffffff',
        status: false,
      },
      {
        type: 'image',
        id: uid(),
        name: image.name,
        src: image.src,
        x: x + (w - iw) / 2,
        y: y + (h - ih) / 2,
        w: iw,
        h: ih,
      },
    ]
  })
}

export async function readImage(file) {
  if (!/^image\/(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.type) || file.size > 20e6)
    throw Error('Choose a PNG, JPEG, GIF, WebP, AVIF or BMP under 20 MB.')
  const src = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(Error('Image could not be opened'))
    reader.readAsDataURL(file)
  })
  const image = new Image()
  image.src = src
  await image.decode()
  if (!image.naturalWidth || !image.naturalHeight) throw Error('Empty image')
  return { src, width: image.naturalWidth, height: image.naturalHeight, name: file.name }
}
