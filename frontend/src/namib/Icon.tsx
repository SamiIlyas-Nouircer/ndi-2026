const paths = {
  mountain: 'M2 20 9 7l5 8 3-5 5 10H2Zm5-9 2 2 2-2',
  book: 'M12 6c-2-2-5-3-9-2v15c4-1 7 0 9 2 2-2 5-3 9-2V4c-4-1-7 0-9 2Zm0 0v15',
  map: 'm3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15',
  expand: 'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4',
  collapse: 'M4 8h4V4m12 4h-4V4M8 20v-4H4m12 4v-4h4',
  pin: 'M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',
  drop: 'M12 3c-2 4-6 8-6 12a6 6 0 0 0 12 0c0-4-4-8-6-12Z',
  radio: 'M3 9h18v11H3zM7 9l9-5m-9 9h5m-5 3h5m5-3v3',
  route: 'M6 8v8a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3v-5M9 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm12 3a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  check: 'm5 12 4 4L19 6',
  chevron: 'm9 18 6-6-6-6',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  locate: 'M12 2v4m0 12v4M2 12h4m12 0h4m-4 0a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z',
  play: 'm8 5 12 7-12 7V5Z',
  pause: 'M9 5v14m6-14v14',
  reset: 'M4 10a8 8 0 1 1 1 7m-1-7V4m0 6h6',
  alert: 'M12 8v5m0 4h.01M10 4a2 2 0 0 1 4 0l7 14a2 2 0 0 1-2 3H5a2 2 0 0 1-2-3L10 4Z',
  layers: 'm12 3 10 5-10 5L2 8l10-5Zm10 9-10 5-10-5m20 4-10 5-10-5',
  battery: 'M3 7h16v10H3zM21 10v4M6 10v4m3-4v4m3-4v4',
  signal: 'M4 19v-3m5 3v-6m5 6V9m5 10V5',
  camera: 'M3 7h18v13H3zM7 7l2-3h6l2 3m-2 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  close: 'm6 6 12 12M18 6 6 18',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-9-9h18M12 3c2.4 2.5 3.5 5.5 3.5 9s-1.1 6.5-3.5 9c-2.4-2.5-3.5-5.5-3.5-9s1.1-6.5 3.5-9Z',
  key: 'M14.5 6a4.5 4.5 0 1 1-4.2 6.1H3v3h3v3h3v-3h1.3A4.5 4.5 0 0 1 14.5 6Zm1.5 4.5h.01',
  radar: 'M12 12 18 6M12 3a9 9 0 1 0 9 9m-9-5a5 5 0 1 0 5 5m-5-1a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z',
  stop: 'M7 7h10v10H7z',
  hand: 'M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-6.5a1.5 1.5 0 0 1 3 0V11m0-5a1.5 1.5 0 0 1 3 0v5m0-3a1.5 1.5 0 0 1 3 0v6a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-2.7L3.6 14a1.5 1.5 0 0 1 2.4-1.8L8 14.5',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Zm7 12 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z',
  keyboard: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M18 10h.01M7 14h10',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4l3 2',
  shield: 'M12 3 4 6v6c0 5 3.4 8 8 9 4.6-1 8-4 8-9V6l-8-3Zm-3.5 9 2.3 2.3L15.5 10',
  gauge: 'M4 18a8 8 0 1 1 16 0M12 18l4-6',
} as const

export function Icon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  )
}
