import { act, within } from '@testing-library/preact'
import { expect, it, vi } from 'vitest'
import { serveApi } from './test/fixtures'

const mountedRoots = vi.hoisted((): { unmount: () => void }[] => [])

vi.mock('react-dom/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('react-dom/client')>()
  return {
    ...original,
    createRoot(...args: Parameters<typeof original.createRoot>) {
      const root = original.createRoot(...args)
      mountedRoots.push(root)
      return root
    },
  }
})

it('boots the mission cockpit in the real application root', async () => {
  const parent = document.createElement('div')
  parent.id = 'root'
  document.body.append(parent)
  const previousHash = location.hash
  location.hash = ''
  serveApi()

  try {
    await act(async () => { await import('./main') })
    const app = within(parent)
    expect(await app.findByRole('heading', { level: 1, name: 'Cockpit' })).toBeTruthy()
    expect(app.getByRole('link', { name: 'Cockpit' }).getAttribute('aria-current')).toBe('page')
  } finally {
    await act(async () => { mountedRoots.splice(0).forEach((root) => root.unmount()) })
    parent.remove()
    location.hash = previousHash
    vi.unstubAllGlobals()
  }
})
