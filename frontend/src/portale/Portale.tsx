import { useState } from 'react'
import { Cursor } from './Cursor'
import { Page } from './Page'
import './tokens.css'
import './global.css'

// The Portale intro: the pinned two-screen page and its cursor, scoped under .portale.
export function Portale() {
  const [reduced] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  return (
    <div className="portale">
      <Page reduced={reduced} />
      <Cursor />
    </div>
  )
}
