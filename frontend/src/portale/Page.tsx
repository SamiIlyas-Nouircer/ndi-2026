import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useEffect, useRef, useState } from 'react'
import { markHandoff } from './handoff'
import { HeroCopy } from './HeroCopy'
import { loadImages } from './loadImages'
import { Nav } from './Nav'
import s from './Page.module.css'
import { ASSET, BRAND } from './assets'
import { Portal, type PortalState } from './Portal'
import { Preloader } from './Preloader'
import { segment as seg } from './quad'
import { Ready } from './Ready'

gsap.registerPlugin(ScrollTrigger)

const PHOTOS = [`${ASSET}/desert.webp`, `${BRAND}/card.svg`]
const FONT_WEIGHTS = ['300', '400', '500']
const FONT_TIMEOUT_MS = 1500
const LOAD_SHARE = 90 // the counter never shows 100 before everything is ready
const FOLLOW_S = 0.4
const SCROLL_SCREENS = 1.5
const SCRUB = 0.6
const RISE = 120 // design px the hero copy moves up
const RISE_SEG = [0.2, 0.8] as const
const READY_FADE = [0.79, 0.81] as const
const DARK_AT = 0.76
const REVEAL_AT = 0.8
const UNREVEAL_AT = 0.74
const REDUCED_FADE = [0.3, 0.6] as const
const TILT_Y = 8
const TILT_X = 6
const READY_PARTS = '[data-ready]:not([data-ready="screen"]):not([data-ready="float"]):not([data-ready="img"])'

type Theme = 'light' | 'dark'

function loadIntroFonts(signal: AbortSignal): Promise<void> {
  const fonts = document.fonts
  if (!fonts) return Promise.resolve()

  return new Promise((resolve) => {
    const stylesheet = document.createElement('link')
    stylesheet.rel = 'stylesheet'
    stylesheet.href = 'https://fonts.googleapis.com/css2?family=Geist:wght@300;400;500&display=swap'

    const finish = () => {
      window.clearTimeout(timer)
      resolve()
    }
    const useFallback = () => {
      stylesheet.remove()
      finish()
    }
    const timer = window.setTimeout(useFallback, FONT_TIMEOUT_MS)

    // The font faces are only available to the loader once the stylesheet is ready.
    stylesheet.addEventListener('load', () => {
      void Promise.all(FONT_WEIGHTS.map((weight) => fonts.load(`${weight} 1em "Geist"`)))
        .then((faces) => (faces.every((weight) => weight.length > 0) ? finish() : useFallback()), useFallback)
    }, { once: true, signal })
    stylesheet.addEventListener('error', useFallback, { once: true, signal })
    signal.addEventListener('abort', useFallback, { once: true })
    document.head.append(stylesheet)
  })
}

// Owns loading, the intro timeline and the scroll transition; Portal draws from `state`.
export function Page({ reduced }: { reduced: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  const main = useRef<HTMLElement>(null)
  const state = useRef<PortalState>({ scale: reduced ? 1 : 0, face: reduced ? 1 : 0, flash: 0, p: 0 })
  const counter = useRef({ v: 0 })
  const [photos, setPhotos] = useState<(string | null)[] | null>(null)
  const [theme, setTheme] = useState<Theme>('light')

  const showCount = () => {
    const el = root.current?.querySelector('[data-counter]')
    if (el) el.textContent = String(Math.round(counter.current.v)).padStart(2, '0')
  }

  // M1 · loading: lock the page at the top, fetch both photos with byte progress and the fonts.
  useEffect(() => {
    const html = document.documentElement
    const count = counter.current
    history.scrollRestoration = 'manual'
    window.scrollTo(0, 0)
    html.setAttribute('data-locked', '')
    const ctrl = new AbortController()
    let alive = true
    let shown = 0
    const follow = gsap.quickTo(count, 'v', { duration: FOLLOW_S, ease: 'power1.out', onUpdate: showCount })
    const fonts = loadIntroFonts(ctrl.signal)
    const images = loadImages(
      PHOTOS,
      (f) => {
        shown = Math.max(shown, f * LOAD_SHARE)
        follow(shown)
      },
      ctrl.signal,
    )
    void Promise.all([images, fonts]).then(([urls]) => {
      if (alive) setPhotos(urls)
      else urls.forEach((u) => u && URL.revokeObjectURL(u))
    })
    // All placeholder links go to « # »: a jump there would rewind the pinned page.
    const click = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.('a[href="#"]')) e.preventDefault()
    }
    document.addEventListener('click', click)
    return () => {
      alive = false
      ctrl.abort()
      gsap.killTweensOf(count)
      document.removeEventListener('click', click)
      html.removeAttribute('data-locked')
      history.scrollRestoration = 'auto'
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => photos?.forEach((u) => u && URL.revokeObjectURL(u)), [photos])

  // Once loaded: the intro (M1), the scroll transition (M3), the second screen (M4), the nav (M5).
  useEffect(() => {
    if (!photos) return
    const html = document.documentElement
    const st = state.current
    const el = main.current!
    const hero = el.querySelector<HTMLElement>('[data-hero]')!
    const ready = el.querySelector<HTMLElement>('[data-ready="screen"]')!
    const veil = root.current!.querySelector<HTMLElement>('[data-veil]')!
    let themeNow: Theme = 'light'
    const toTheme = (t: Theme) => {
      if (t !== themeNow) setTheme((themeNow = t))
    }
    const unlock = () => {
      html.removeAttribute('data-locked')
      ScrollTrigger.refresh()
    }

    const ctx = gsap.context((self) => {
      const blurIn = (tl: gsap.core.Timeline, target: string, blur: number, at: number) =>
        tl.fromTo(
          target,
          { opacity: 0, filter: `blur(${blur}px)` },
          { opacity: 1, filter: 'blur(0px)', duration: 0.6, ease: 'power2.out', clearProps: 'filter' },
          at,
        )
      const words = (tl: gsap.core.Timeline, line: string, at: number) =>
        tl
          .set(line, { opacity: 1 }, at)
          .fromTo(
            `${line} [data-word]`,
            { opacity: 0, filter: 'blur(12px)', yPercent: 25 },
            { opacity: 1, filter: 'blur(0px)', yPercent: 0, duration: 0.7, ease: 'power2.out', stagger: 0.09, clearProps: 'filter,transform' },
            at,
          )
      const intro = ['[data-intro="nav"]', '[data-intro="badge"]', '[data-intro="headline"]', '[data-intro="buttons"]', '[data-intro="lead"]']

      const tl = gsap.timeline()
      if (reduced) {
        gsap.set('[data-layer]', { opacity: 0 })
        tl.to(['[data-layer]', ...intro], { opacity: 1, duration: 0.4, ease: 'power1.out' }, 0)
        tl.call(unlock, undefined, 0.4)
      } else {
        gsap.killTweensOf(counter.current)
        tl.to(counter.current, { v: 100, duration: 0.5, ease: 'power1.out', onUpdate: showCount }, 0)
        tl.to('[data-intro="counter"]', { opacity: 0, duration: 0.15, ease: 'power1.in' }, 0.5)
        tl.to(st, { scale: 1, duration: 0.85, ease: 'power2.out' }, 0.6)
        tl.to('[data-intro="wordmark"]', { opacity: 0, duration: 0.4, ease: 'power1.out' }, 0.7)
        tl.to(st, { keyframes: { face: [0, 0.8, 0.15, 1, 0.55, 1] }, duration: 0.45, ease: 'none' }, 1.05)
        tl.to(st, { keyframes: { flash: [0, 1, 0] }, duration: 0.7, ease: 'power1.out' }, 1.05)
        blurIn(tl, '[data-intro="badge"]', 10, 1.1)
        blurIn(tl, '[data-intro="nav"]', 8, 1.15)
        words(tl, '[data-intro="headline"]', 1.25)
        blurIn(tl, '[data-intro="buttons"]', 10, 1.55)
        blurIn(tl, '[data-intro="lead"]', 10, 1.85)
        tl.call(unlock, undefined, 2.3)
      }

      // M4 · the second screen: played at the end of the portal, reversed twice as fast.
      const reveal = gsap.timeline({ paused: true })
      if (reduced) {
        reveal.to(READY_PARTS, { opacity: 1, duration: 0.4, ease: 'power1.out' })
      } else {
        reveal.to('[data-ready="card"]', { opacity: 1, duration: 0.5, ease: 'power1.out' }, 0)
        reveal.fromTo(
          '[data-ready="float"]',
          { rotationY: -70, rotation: 18, scale: 0.75, filter: 'blur(16px) brightness(1.6)' },
          { rotationY: 0, rotation: 0, scale: 1, filter: 'blur(0px) brightness(1)', duration: 1.4, ease: 'power3.out', clearProps: 'filter' },
          0,
        )
        words(reveal, '[data-ready="h1"]', 0.15)
        words(reveal, '[data-ready="h2"]', 0.3)
        reveal.to('[data-ready="wordmark"]', { opacity: 1, duration: 1, ease: 'power1.out' }, 0.4)
        blurIn(reveal, '[data-ready="more"]', 10, 0.55)
        blurIn(reveal, '[data-ready="text"]', 10, 0.65)
        blurIn(reveal, '[data-ready="button"]', 10, 0.75)
        blurIn(reveal, '[data-ready="scroll"]', 10, 0.9)

        // the bank card floats, and tilts towards the pointer
        const img = el.querySelector('[data-ready="img"]')
        if (img) {
          gsap.set(img, { transformPerspective: 1200 })
          gsap.fromTo(img, { yPercent: 0.75, rotation: -0.75 }, { yPercent: -0.75, rotation: 0.75, duration: 3.2, ease: 'sine.inOut', yoyo: true, repeat: -1 })
          const ry = gsap.quickTo(img, 'rotationY', { duration: 0.8, ease: 'power2.out' })
          const rx = gsap.quickTo(img, 'rotationX', { duration: 0.8, ease: 'power2.out' })
          const tilt = (e: PointerEvent) => {
            ry((e.clientX / innerWidth - 0.5) * 2 * TILT_Y)
            rx(-(e.clientY / innerHeight - 0.5) * 2 * TILT_X)
          }
          window.addEventListener('pointermove', tilt)
          self.add(() => () => window.removeEventListener('pointermove', tilt))
        }
      }

      // M3 · through the portal: the pinned screen, scrubbed by the scroll.
      let revealed = false
      const show = (on: boolean, back: boolean) => {
        if (on && !revealed) {
          revealed = true
          reveal.timeScale(1).play()
        } else if (back && revealed) {
          revealed = false
          reveal.timeScale(2).reverse()
        }
      }
      const fade = (r: number) => {
        ready.style.opacity = String(r)
        ready.style.visibility = r > 0 ? 'visible' : 'hidden'
      }
      const apply = (p: number) => {
        st.p = p
        if (reduced) {
          const r = seg(p, ...REDUCED_FADE)
          fade(r)
          toTheme(r >= 1 ? 'dark' : 'light')
          show(r >= 1, p < REDUCED_FADE[0])
          return
        }
        hero.style.transform = `translateY(calc(${+(-RISE * seg(p, ...RISE_SEG)).toFixed(2)} * var(--u)))`
        fade(seg(p, ...READY_FADE))
        toTheme(p >= DARK_AT ? 'dark' : 'light')
        show(p >= REVEAL_AT, p < UNREVEAL_AT)
      }
      // M6 · leaving for the app: the copy blurs away, the portal opens to white, then the route changes.
      const proxy = { p: 0 }
      let leaving = false
      const leave = (e: MouseEvent) => {
        const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="#/"]')
        if (!a || a.hasAttribute('data-skip-intro') || e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey) return
        e.preventDefault()
        if (leaving) return
        leaving = true
        const go = () => {
          markHandoff()
          location.hash = a.getAttribute('href')!
        }
        const out = gsap.timeline({ onComplete: go })
        const copy = ['[data-intro="nav"]', '[data-hero] > *', '[data-ready]:not([data-ready="screen"])']
        if (reduced) {
          out.to(el, { opacity: 0, duration: 0.3, ease: 'power1.out' })
          return
        }
        out.to(copy, { opacity: 0, filter: 'blur(14px)', yPercent: -12, duration: 0.45, ease: 'power2.in', stagger: 0.03 }, 0)
        out.to(proxy, { p: 1, duration: 0.9, ease: 'power3.inOut', onUpdate: () => (st.p = Math.max(st.p, proxy.p)) }, 0.1)
        out.to(st, { scale: 1.08, duration: 0.9, ease: 'power3.inOut' }, 0.1)
        out.to(ready, { opacity: 0, duration: 0.3, ease: 'power1.out' }, 0.1)
        out.fromTo(veil, { opacity: 0 }, { opacity: 1, duration: 0.35, ease: 'power1.in' }, 0.7)
      }
      document.addEventListener('click', leave)
      self.add(() => () => document.removeEventListener('click', leave))

      ScrollTrigger.config({ ignoreMobileResize: true })
      gsap.to(proxy, {
        p: 1,
        ease: 'none',
        onUpdate: () => apply(proxy.p),
        scrollTrigger: {
          trigger: el,
          start: 'top top',
          end: () => `+=${innerHeight * SCROLL_SCREENS}`,
          pin: true,
          scrub: reduced ? true : SCRUB,
          invalidateOnRefresh: true,
        },
      })
    }, root.current!)
    return () => {
      ctx.revert()
      html.removeAttribute('data-locked')
    }
  }, [photos, reduced])

  return (
    <div ref={root}>
      <a href="#/" className={s.skipIntro} data-skip-intro="">Accès direct au cockpit</a>
      <Nav theme={theme} />
      <div>
        <main ref={main} className={s.main}>
          <Preloader hidden={reduced} />
          <Portal state={state} photo={photos?.[0] ?? null} reduced={reduced} />
          <HeroCopy />
          <Ready card={photos?.[1] ?? null} />
        </main>
      </div>
      <div data-veil className={s.veil} aria-hidden="true" />
    </div>
  )
}
