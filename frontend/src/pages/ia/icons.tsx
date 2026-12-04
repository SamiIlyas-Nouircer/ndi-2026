// Line icons drawn for this page: the checkpoints of the trail and the tiles of the control deck.
const PATHS = {
  ia: 'M12 3v3m0 12v3M3 12h3m12 0h3M7.5 7.5h9v9h-9zM10 10.5v3m4-3v3',
  cle: 'M11.5 15a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm-1.2-2.8L20 2.5M16.5 6l2.5 2.5M13.5 9l2 2',
  origine: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm3.5 5.5-2 5-5 2 2-5 5-2Z',
  format: 'M9 4c-2 0-3 1-3 3v2c0 1.5-1 3-2.5 3C5 12 6 13.5 6 15v2c0 2 1 3 3 3m6-16c2 0 3 1 3 3v2c0 1.5 1 3 2.5 3-1.5 0-2.5 1.5-2.5 3v2c0 2-1 3-3 3',
  bouclier: 'M12 3 4.5 6v6c0 4.5 3.200 7.800 7.5 9 4.300-1.200 7.5-4.5 7.5-9V6L12 3Zm-3 9 2.200 2.200L15.5 10',
  humain: 'M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-1V4.5a1.5 1.5 0 0 1 3 0V11m0-4.5a1.5 1.5 0 0 1 3 0V14c0 4-2.5 7-6 7-3 0-4.5-1.5-6-4l-2-3.5a1.5 1.5 0 0 1 2.600-1.5L8 14',
  cockpit: 'M3 20 12 5l9 15H3Zm9-15V2m0 0 5 1.5L12 5m-2.5 15 2.5-5 2.5 5',
  levier: 'M5 20h14M8 20v-3h8v3M12 17 16 5m0 0a2 2 0 1 0-.01 0',
  rediffusion: 'M4 12a8 8 0 1 0 2.5-5.800M4 4v4.5h4.5M10 9l5 3-5 3V9Z',
  cible: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 4a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  )
}
