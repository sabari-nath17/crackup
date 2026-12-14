// M11: Voice notes with Web Speech API and audio recording

/**
 * Check if Web Speech API is available
 * @returns {boolean}
 */
export function isVoiceSupported() {
  return 'webkitSpeechRecognition' in window || 'SpeechRecognition' in window
}

/**
 * Check if MediaRecorder API is available
 * @returns {boolean}
 */
export function isRecordingSupported() {
  return 'MediaRecorder' in window && navigator.mediaDevices?.getUserMedia !== undefined
}

/**
 * Create a speech recognition instance
 * @param {Object} options
 * @param {string} options.lang - Language code (default 'en-US')
 * @param {boolean} options.continuous - Continuous recognition
 * @param {boolean} options.interimResults - Return interim results
 * @param {Function} options.onResult - Callback for results
 * @param {Function} options.onError - Callback for errors
 * @param {Function} options.onEnd - Callback when recognition ends
 * @returns {Object | null} Recognition instance or null if not supported
 */
export function createSpeechRecognition(options = {}) {
  if (!isVoiceSupported()) return null

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
  const recognition = new SpeechRecognition()

  recognition.lang = options.lang || 'en-US'
  recognition.continuous = options.continuous ?? false
  recognition.interimResults = options.interimResults ?? true
  recognition.maxAlternatives = 1

  if (options.onResult) {
    recognition.onresult = (event) => {
      let transcript = ''
      let isFinal = false

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]
        transcript += result[0].transcript
        if (result.isFinal) {
          isFinal = true
        }
      }

      options.onResult({ transcript, isFinal })
    }
  }

  if (options.onError) {
    recognition.onerror = (event) => {
      options.onError(event.error)
    }
  }

  if (options.onEnd) {
    recognition.onend = options.onEnd
  }

  return recognition
}

/**
 * Create an audio recorder
 * @param {Object} options
 * @param {number} options.maxDurationMs - Maximum recording duration (default 60000 = 1 min)
 * @param {number} options.maxSizeBytes - Maximum data URL size (default 500KB)
 * @param {Function} options.onData - Callback when data is available
 * @param {Function} options.onStop - Callback when recording stops
 * @param {Function} options.onError - Callback for errors
 * @returns {Promise<Object | null>} Recorder instance or null if not supported
 */
export async function createAudioRecorder(options = {}) {
  if (!isRecordingSupported()) return null

  const maxDuration = options.maxDurationMs || 60000  // 1 minute default
  const maxSize = options.maxSizeBytes || 500 * 1024  // 500KB default

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })

    // Try to use audio/webm;codecs=opus if supported, fall back to default
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : ''

    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {})
    const chunks = []
    let startTime = null
    let stopTimer = null
    let cancelled = false

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunks.push(event.data)
        if (options.onData) {
          options.onData(event.data)
        }
      }
    }

    recorder.onstop = async () => {
      clearTimeout(stopTimer)

      // Stop all tracks
      stream.getTracks().forEach(track => track.stop())
      if (cancelled) return

      const blob = new Blob(chunks, { type: recorder.mimeType })

      // Check size limit
      if (blob.size > maxSize) {
        if (options.onError) {
          options.onError('Recording too large. Maximum size is ' + Math.round(maxSize / 1024) + 'KB.')
        }
        return
      }

      // Convert to data URL
      const reader = new FileReader()
      reader.onloadend = () => {
        const dataUrl = reader.result
        const duration = startTime ? Date.now() - startTime : 0

        if (options.onStop) {
          options.onStop({
            dataUrl,
            blob,
            duration,
            mimeType: recorder.mimeType,
            size: blob.size
          })
        }
      }
      reader.onerror = () => {
        if (options.onError) {
          options.onError('Failed to convert audio to data URL.')
        }
      }
      reader.readAsDataURL(blob)
    }

    recorder.onerror = (event) => {
      clearTimeout(stopTimer)
      stream.getTracks().forEach(track => track.stop())
      if (options.onError) {
        options.onError('Recording failed: ' + event.error)
      }
    }

    return {
      start: () => {
        chunks.length = 0
        startTime = Date.now()
        recorder.start()

        // Auto-stop after max duration
        stopTimer = setTimeout(() => {
          if (recorder.state === 'recording') {
            recorder.stop()
          }
        }, maxDuration)
      },
      stop: () => {
        if (recorder.state === 'recording') {
          recorder.stop()
        }
      },
      pause: () => {
        if (recorder.state === 'recording') {
          recorder.pause()
        }
      },
      resume: () => {
        if (recorder.state === 'paused') {
          recorder.resume()
        }
      },
      get state() {
        return recorder.state
      },
      cancel: () => {
        cancelled = true
        clearTimeout(stopTimer)
        if (recorder.state !== 'inactive') {
          recorder.stop()
        }
        stream.getTracks().forEach(track => track.stop())
      }
    }
  } catch (err) {
    if (options.onError) {
      options.onError('Microphone access denied or unavailable.')
    }
    return null
  }
}

/**
 * Estimate the size of a data URL
 * @param {string} dataUrl
 * @returns {number} Size in bytes
 */
export function dataUrlSize(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return 0

  // Data URL format: data:[<mime>][;base64],<data>
  const idx = dataUrl.indexOf(',')
  if (idx === -1) return 0

  const data = dataUrl.slice(idx + 1)

  // Base64 encoding: 4 characters per 3 bytes
  // But we need to account for padding
  const padding = (data.match(/=/g) || []).length
  return Math.floor((data.length * 3) / 4) - padding
}

/**
 * Validate that a data URL is within size limits and is audio
 * @param {string} dataUrl
 * @param {number} maxSizeBytes
 * @returns {{ valid: boolean, error?: string, size?: number }}
 */
export function validateAudioDataUrl(dataUrl, maxSizeBytes = 500 * 1024) {
  if (!dataUrl || typeof dataUrl !== 'string') {
    return { valid: false, error: 'Invalid data URL' }
  }

  if (!dataUrl.startsWith('data:audio/')) {
    return { valid: false, error: 'Not an audio data URL' }
  }

  const size = dataUrlSize(dataUrl)
  if (size > maxSizeBytes) {
    return {
      valid: false,
      error: `Audio too large (${Math.round(size / 1024)}KB, max ${Math.round(maxSizeBytes / 1024)}KB)`,
      size
    }
  }

  return { valid: true, size }
}

/**
 * React hook-style wrapper for speech recognition (export for use in components)
 */
export function useSpeechRecognition() {
  let recognition = null
  let isListening = false

  return {
    isSupported: isVoiceSupported(),
    start: (callbacks) => {
      if (recognition || !isVoiceSupported()) return false

      recognition = createSpeechRecognition(callbacks)
      if (recognition) {
        recognition.start()
        isListening = true
        return true
      }
      return false
    },
    stop: () => {
      if (recognition && isListening) {
        recognition.stop()
        isListening = false
      }
    },
    abort: () => {
      if (recognition) {
        recognition.abort()
        recognition = null
        isListening = false
      }
    },
    get isListening() {
      return isListening
    }
  }
}

// ---- Stored voice notes -----------------------------------------------------
// A voice note is kept in the one M11 intent field, `voice`, keyed by annotation
// id: { mime, data, ms }. It is bounded per note and per sketch, and `data` must
// be a base64 audio data URL, so it is safe to hand to an <audio> element.
export const voiceLimits = { bytes: 500 * 1024, ms: 60000, count: 20, total: 4 * 1024 * 1024 }
const audioUrl = /^data:audio\/(?:webm|ogg|mp4|mpeg|wav|x-m4a)(?:;codecs=[a-z0-9.]+)?;base64,[A-Za-z0-9+/]+={0,2}$/i

/** True when `v` is a well-formed, bounded voice note. */
export function validVoice(v) {
  return (
    !!v &&
    typeof v === 'object' &&
    typeof v.data === 'string' &&
    v.data.length <= voiceLimits.bytes * 1.4 &&
    audioUrl.test(v.data) &&
    dataUrlSize(v.data) <= voiceLimits.bytes &&
    Number.isFinite(v.ms) &&
    v.ms >= 0 &&
    v.ms <= voiceLimits.ms + 500
  )
}
/** The audio source of a stored note, or '' when it is not safe to play. */
export const voiceSrc = (v) => (validVoice(v) ? v.data : '')
const used = (intent) => Object.values(intent.voice || {}).reduce((n, v) => n + dataUrlSize(v?.data), 0)

/** Intent with a note attached to annotation `id`, or an Error message in `error`. */
export function setVoice(intent, id, note) {
  if (!intent.annotations.some((a) => a.id === id)) return { error: 'That annotation no longer exists.' }
  if (!validVoice(note)) return { error: 'This recording is too large or is not audio.' }
  const rest = { ...(intent.voice || {}) }
  delete rest[id]
  if (Object.keys(rest).length >= voiceLimits.count) return { error: 'This sketch holds up to ' + voiceLimits.count + ' voice notes.' }
  if (used({ voice: rest }) + dataUrlSize(note.data) > voiceLimits.total)
    return { error: 'Voice notes in this sketch are at their size limit. Remove one first.' }
  return { intent: { ...intent, voice: { ...rest, [id]: { mime: note.mime || 'audio/webm', data: note.data, ms: Math.round(note.ms) } } } }
}
/** Intent without the note of one annotation, or of every annotation that is gone. */
export function pruneVoice(intent, id) {
  if (!intent.voice) return intent
  const ids = new Set(intent.annotations.map((a) => a.id))
  const voice = Object.fromEntries(Object.entries(intent.voice).filter(([k]) => k !== id && ids.has(k)))
  return Object.keys(voice).length === Object.keys(intent.voice).length ? intent : { ...intent, voice }
}
