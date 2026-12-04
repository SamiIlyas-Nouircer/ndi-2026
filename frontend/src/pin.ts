import { useEffect, useState } from 'react'

// The cockpit PIN, typed by a person: kept in this page's memory only, never in storage,
// the URL or the build. Shared by every human control (Approve, Cut the AI link, jury keys):
// typed once in any PIN field, it fills them all.
let memoryPin = ''
const fields = new Set<(pin: string) => void>()

export const getPin = () => memoryPin
export const setPin = (pin: string) => {
  memoryPin = pin
  for (const show of fields) show(pin)
}

// A PIN field's value, kept in step with every other PIN field on the page.
export function usePin(): [string, (pin: string) => void] {
  const [pin, show] = useState(getPin)
  useEffect(() => {
    fields.add(show)
    return () => {
      fields.delete(show)
    }
  }, [])
  return [pin, setPin]
}
