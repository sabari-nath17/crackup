// M11: dictation, audio notes and the editable transcript for one annotation.
import React, { useEffect, useRef, useState } from 'react'
import { Mic, Square, Trash2 } from 'lucide-react'
import { limits } from './intent.ts'
import {
  createAudioRecorder,
  createSpeechRecognition,
  isRecordingSupported,
  isVoiceSupported,
  pruneVoice,
  setVoice,
  voiceLimits,
  voiceSrc,
} from './voice'

/** Dictation into text: calls `onText` with the final transcript of each phrase. */
export function useDictation(onText, notify) {
  const [listening, setListening] = useState(false)
  const rec = useRef(null)
  useEffect(() => () => rec.current?.abort?.(), [])
  const supported = isVoiceSupported()
  function toggle() {
    if (rec.current) return rec.current.stop()
    const r = createSpeechRecognition({
      continuous: true,
      interimResults: false,
      onResult: ({ transcript, isFinal }) => isFinal && transcript.trim() && onText(transcript.trim()),
      onError: (error) => notify?.(error === 'not-allowed' ? 'Microphone access was refused. Type the text instead.' : 'Dictation stopped. Type the text instead.'),
      onEnd: () => {
        rec.current = null
        setListening(false)
      },
    })
    if (!r) return notify?.('Dictation is not available here. Type the text instead.')
    rec.current = r
    setListening(true)
    try {
      r.start()
    } catch {
      rec.current = null
      setListening(false)
    }
  }
  return { supported, listening, toggle }
}

/** The dictation button, shown only where the browser can listen. */
export function DictateButton({ onText, notify }) {
  const d = useDictation(onText, notify)
  if (!d.supported) return null
  return (
    <button
      type="button"
      className="voice-dictate"
      aria-label={d.listening ? 'Stop dictation' : 'Dictate'}
      aria-pressed={d.listening}
      title={d.listening ? 'Stop dictation' : 'Dictate the text'}
      onClick={d.toggle}
    >
      {d.listening ? <Square size={16} /> : <Mic size={16} />}
    </button>
  )
}

/** Voice section of the annotation inspector. The Text field above is always the
 * editable transcript; this adds dictation and a bounded audio attachment. */
export function VoiceNote({ e, a }) {
  const [recording, setRecording] = useState(false)
  const recorder = useRef(null)
  useEffect(() => () => recorder.current?.cancel(), [])
  const note = e.intent.voice?.[a.id]
  const dictate = useDictation(
    (heard) => e.editNote(a.id, { text: (a.text ? a.text + ' ' : '') + heard.slice(0, limits.notes) }),
    e.notify,
  )
  async function record() {
    if (recorder.current) return recorder.current.stop()
    const r = await createAudioRecorder({
      maxDurationMs: voiceLimits.ms,
      maxSizeBytes: voiceLimits.bytes,
      onError: (message) => {
        recorder.current = null
        setRecording(false)
        e.notify(message)
      },
      onStop: ({ dataUrl, duration, mimeType }) => {
        recorder.current = null
        setRecording(false)
        const result = e.change((i) => {
          const out = setVoice(i, a.id, { mime: (mimeType || 'audio/webm').split(';')[0], data: dataUrl, ms: duration })
          if (out.error) throw Error(out.error)
          return out.intent
        })
        if (result) e.notify('Voice note saved')
      },
    })
    if (!r) return
    recorder.current = r
    setRecording(true)
    r.start()
  }
  const canRecord = isRecordingSupported()
  const src = voiceSrc(note)
  return (
    <section className="voice-note" aria-label="Voice note">
      {a.ink?.length > 0 && (
        <p className="voice-hint">
          Your handwriting stays as ink. Type what it says in Text: that transcription is yours to edit.
        </p>
      )}
      <div className="voice-row">
        {dictate.supported ? (
          <button type="button" aria-pressed={dictate.listening} onClick={dictate.toggle}>
            {dictate.listening ? <Square size={16} /> : <Mic size={16} />}
            <span>{dictate.listening ? 'Stop dictation' : 'Dictate text'}</span>
          </button>
        ) : (
          <small>Dictation is not available in this browser. Type the transcript in Text.</small>
        )}
        {canRecord ? (
          <button type="button" aria-pressed={recording} onClick={record}>
            {recording ? <Square size={16} /> : <Mic size={16} />}
            <span>{recording ? 'Stop recording' : note ? 'Record again' : 'Record audio'}</span>
          </button>
        ) : (
          <small>Audio recording is not available in this browser.</small>
        )}
      </div>
      {src && (
        <div className="voice-row">
          <audio controls src={src} aria-label="Voice note" />
          <button
            type="button"
            aria-label="Remove voice note"
            onClick={() => e.change((i) => pruneVoice(i, a.id))}
          >
            <Trash2 size={16} />
          </button>
        </div>
      )}
      {note && !src && <small>This voice note cannot be played here.</small>}
    </section>
  )
}
