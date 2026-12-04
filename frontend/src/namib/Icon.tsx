const paths = {
  mountain: 'M2 20 9 7l5 8 3-5 5 10H2Zm5-9 2 2 2-2',
  book: 'M12 6c-2-2-5-3-9-2v15c4-1 7 0 9 2 2-2 5-3 9-2V4c-4-1-7 0-9 2Zm0 0v15',
  map: 'm3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15',
  expand: 'M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4',
  collapse: 'M4 8h4V4m12 4h-4V4M8 20v-4H4m12 4v-4h4',
  pin: 'M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',
  drop: 'M12 3c-2 4-6 8-6 12a6 6 0 0 0 12 0c0-4-4-8-6-12Z',
  heart: 'M12 20 4.5 12.5a4.5 4.5 0 0 1 6.36-6.36L12 7.28l1.14-1.14a4.5 4.5 0 0 1 6.36 6.36L12 20Z',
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
} as const

export function Icon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  )
}
