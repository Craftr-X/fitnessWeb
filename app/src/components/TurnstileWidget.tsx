import { useEffect, useRef } from 'react'

interface TurnstileRenderOptions {
  sitekey: string
  theme?: 'light' | 'dark' | 'auto'
  callback?: (token: string) => void
  'expired-callback'?: () => void
  'error-callback'?: () => void
}

interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string
  reset: (widgetId?: string) => void
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const TURNSTILE_LOAD_TIMEOUT_MS = 10_000
let scriptPromise: Promise<TurnstileApi> | null = null

function loadTurnstileScript(): Promise<TurnstileApi> {
  if (typeof window !== 'undefined' && window.turnstile) {
    return Promise.resolve(window.turnstile)
  }
  if (scriptPromise) return scriptPromise
  scriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${TURNSTILE_SCRIPT_SRC}"]`)
    if (existing && existing.dataset.turnstileStatus === 'error') {
      existing.remove()
    } else if (existing) {
      let settled = false
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        existing.remove()
        scriptPromise = null
        reject(new Error('Turnstile script timeout'))
      }, TURNSTILE_LOAD_TIMEOUT_MS)
      existing.addEventListener('load', () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (window.turnstile) resolve(window.turnstile)
        else {
          existing.remove()
          scriptPromise = null
          reject(new Error('Turnstile API unavailable'))
        }
      })
      existing.addEventListener('error', () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        existing.remove()
        scriptPromise = null
        reject(new Error('Failed to load Turnstile script'))
      })
      return
    }
    const script = document.createElement('script')
    script.src = TURNSTILE_SCRIPT_SRC
    script.async = true
    script.defer = true
    script.dataset.turnstileStatus = 'loading'
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      script.dataset.turnstileStatus = 'error'
      script.remove()
      scriptPromise = null
      reject(new Error('Turnstile script timeout'))
    }, TURNSTILE_LOAD_TIMEOUT_MS)
    script.onload = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (window.turnstile) {
        script.dataset.turnstileStatus = 'loaded'
        resolve(window.turnstile)
      } else {
        script.dataset.turnstileStatus = 'error'
        script.remove()
        scriptPromise = null
        reject(new Error('Turnstile API unavailable'))
      }
    }
    script.onerror = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      script.dataset.turnstileStatus = 'error'
      script.remove()
      scriptPromise = null
      reject(new Error('Failed to load Turnstile script'))
    }
    document.head.appendChild(script)
  })
  return scriptPromise
}

interface TurnstileWidgetProps {
  siteKey: string
  /** 递增即重置当前人机验证（Turnstile token 为一次性，每次发信后需重置） */
  resetNonce?: number
  theme?: 'light' | 'dark' | 'auto'
  onVerify: (token: string | null) => void
  onLoadError?: () => void
}

/**
 * Cloudflare Turnstile 显式渲染封装（零第三方 npm 依赖）。
 * 仅当外部配置了 siteKey 时挂载；脚本未就绪或失效时通过 onVerify(null) 通知上层。
 */
export default function TurnstileWidget({
  siteKey,
  resetNonce = 0,
  theme = 'dark',
  onVerify,
  onLoadError,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const widgetIdRef = useRef<string | null>(null)
  const onVerifyRef = useRef(onVerify)
  const onLoadErrorRef = useRef(onLoadError)

  useEffect(() => {
    onVerifyRef.current = onVerify
    onLoadErrorRef.current = onLoadError
  })

  useEffect(() => {
    let cancelled = false
    const el = containerRef.current
    if (!el || !siteKey) return

    void loadTurnstileScript()
      .then((api) => {
        if (cancelled || !containerRef.current) return
        widgetIdRef.current = api.render(containerRef.current, {
          sitekey: siteKey,
          theme,
          callback: (token) => onVerifyRef.current(token),
          'expired-callback': () => onVerifyRef.current(null),
          'error-callback': () => onVerifyRef.current(null),
        })
      })
      .catch(() => {
        if (!cancelled) {
          onVerifyRef.current(null)
          onLoadErrorRef.current?.()
        }
      })

    return () => {
      cancelled = true
      if (widgetIdRef.current != null && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current)
        } catch {
          /* ignore third-party widget cleanup error */
        }
        widgetIdRef.current = null
      }
    }
  }, [siteKey, theme])

  useEffect(() => {
    if (resetNonce === 0) return
    if (widgetIdRef.current != null && window.turnstile) {
      window.turnstile.reset(widgetIdRef.current)
    }
  }, [resetNonce])

  return <div ref={containerRef} className="flex min-h-[65px] items-center justify-center" />
}
