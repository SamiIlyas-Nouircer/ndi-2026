import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type BodyHealth, type BodyHistoryPoint, type BodyWeather, type EmergencyEvent, type Sos } from '../api'

const POLL_MS = 1_500
const STREAM_URL = '/api/v1/health/stream'

type StreamState = {
  data: BodyHealth | null
  history: BodyHistoryPoint[]
  sosLog: Sos[]
  emergencyHistory: EmergencyEvent[]
  streamWeather: BodyWeather | null
  error: string | null
  streamMode: 'sse' | 'polling'
  refresh: () => Promise<void>
}

// Real-time EventSource stream (/api/v1/health/stream, 1.0s) with automatic polling fallback.
export function useHealthStream(): StreamState {
  const [data, setData] = useState<BodyHealth | null>(null)
  const [history, setHistory] = useState<BodyHistoryPoint[]>([])
  const [sosLog, setSosLog] = useState<Sos[]>([])
  const [emergencyHistory, setEmergencyHistory] = useState<EmergencyEvent[]>([])
  const [streamWeather, setStreamWeather] = useState<BodyWeather | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [streamMode, setStreamMode] = useState<'sse' | 'polling'>('polling')
  const sseActive = useRef(false)
  const alive = useRef(true)

  const fetchSnapshot = useCallback(async () => {
    try {
      const [summary, hist, sos] = await Promise.all([api.bodyHealth(), api.bodyHistory(), api.sosHistory()])
      if (!alive.current) return
      setData(summary)
      setHistory(hist)
      setSosLog(sos)
      if (summary.emergency_history) setEmergencyHistory(summary.emergency_history)
      setError(null)
    } catch (e) {
      if (!alive.current) return
      setError((e as Error).message)
    }
  }, [])

  useEffect(() => {
    alive.current = true
    let es: EventSource | null = null
    let pollTimer: ReturnType<typeof setInterval> | null = null

    const startPolling = () => {
      if (pollTimer) return
      setStreamMode('polling')
      pollTimer = setInterval(() => {
        if (!sseActive.current) void fetchSnapshot()
      }, POLL_MS)
    }

    const initialTimer = setTimeout(() => {
      void fetchSnapshot()
    }, 0)

    if (typeof EventSource !== 'undefined') {
      try {
        es = new EventSource(STREAM_URL)
        es.onopen = () => {
          if (!alive.current) return
          sseActive.current = true
          setStreamMode('sse')
          setError(null)
        }
        es.onmessage = (evt) => {
          if (!alive.current) return
          try {
            const payload = JSON.parse(evt.data) as {
              summary: BodyHealth
              history: BodyHistoryPoint[]
              emergency_history?: EmergencyEvent[]
              sos?: Sos[]
              weather?: BodyWeather
            }
            sseActive.current = true
            setStreamMode('sse')
            setData(payload.summary)
            setHistory(payload.history)
            if (payload.emergency_history) setEmergencyHistory(payload.emergency_history)
            if (payload.sos) setSosLog(payload.sos)
            if (payload.weather) setStreamWeather(payload.weather)
            setError(null)
          } catch {
            // ignore malformed frame and let next frame recover
          }
        }
        es.onerror = () => {
          sseActive.current = false
          es?.close()
          es = null
          startPolling()
        }
      } catch {
        startPolling()
      }
    } else {
      startPolling()
    }

    return () => {
      alive.current = false
      sseActive.current = false
      clearTimeout(initialTimer)
      es?.close()
      if (pollTimer) clearInterval(pollTimer)
    }
  }, [fetchSnapshot])

  return { data, history, sosLog, emergencyHistory, streamWeather, error, streamMode, refresh: fetchSnapshot }
}
