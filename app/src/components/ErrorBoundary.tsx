import { Component, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

const RELOAD_FLAG = 'fitup:chunk-reload'
const RELOAD_TTL_MS = 15_000

function isChunkLoadError(error: Error): boolean {
  return (
    /Failed to fetch dynamically imported module/.test(error.message) ||
    /error loading dynamically imported module/i.test(error.message) ||
    error.name === 'ChunkLoadError'
  )
}

/** 渲染异常兜底：显示错误页而不是黑屏 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: unknown) {
    console.error('[FitUp] 渲染异常：', error, info)
    // 新版本发布后，旧页面缓存的 hash 资源已不存在，自动刷新一次拉取新版（15s TTL 防死循环且不永久锁定后续发版）
    if (isChunkLoadError(error)) {
      let last = 0
      try {
        last = Number(sessionStorage.getItem(RELOAD_FLAG) ?? '0')
      } catch {
        last = 0
      }
      const now = Date.now()
      if (!Number.isFinite(last) || now - last >= RELOAD_TTL_MS) {
        try {
          sessionStorage.setItem(RELOAD_FLAG, String(now))
        } catch {
          /* ignore */
        }
        window.location.reload()
      }
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center p-4">
          <Card className="w-full max-w-sm">
            <CardHeader>
              <CardTitle>页面出错了</CardTitle>
              <CardDescription className="break-all text-xs">
                {this.state.error.message}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                className="w-full"
                onClick={() => {
                  try {
                    sessionStorage.removeItem(RELOAD_FLAG)
                  } catch {
                    /* ignore */
                  }
                  window.location.reload()
                }}
              >
                刷新重试
              </Button>
            </CardContent>
          </Card>
        </div>
      )
    }
    return this.props.children
  }
}
