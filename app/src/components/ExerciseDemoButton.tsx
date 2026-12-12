import { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { AlertTriangle, CirclePlay, ImageOff, Loader2, Pause, Play, RotateCcw } from 'lucide-react'
import { pickVideoPoster } from '@/lib/demos'
import type { DemoInfo, DemoSource } from '@/lib/demos'

interface Props {
  exerciseName: string
  demo: DemoInfo
}

/** 单源图片加载超时：卡住/慢 404 时尽快切下一候选，避免干等浏览器 onError */
export const DEMO_SOURCE_TIMEOUT_MS = 2000

/** 视频首帧加载超时：MP4 体积更大（尤其未 faststart 的文件），给足 8 秒避免弱网下误降级为双图轮播 */
export const DEMO_VIDEO_TIMEOUT_MS = 8000

/** 侧面媒体延迟启动：先抢正面带宽，弱网下首屏更快出画面 */
export const DEMO_SIDE_DEFER_MS = 600

/** 双帧循环播放的图片（free-exercise-db 逐帧图，模拟动图效果）。两帧同时加载、按显隐切换，避免切帧时闪烁 */
function AnimatedImg({ url, url2, alt, onLoad, onError }: { url: string; url2: string; alt: string; onLoad: () => void; onError: () => void }) {
  const [frame, setFrame] = useState(0)
  const [frame2Failed, setFrame2Failed] = useState(false)
  const [paused, setPaused] = useState(
    () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  )

  useEffect(() => {
    if (frame2Failed || paused) return
    const timer = setInterval(() => setFrame((f) => 1 - f), 900)
    return () => clearInterval(timer)
  }, [frame2Failed, paused])

  return (
    <>
      <img
        src={url}
        alt={alt}
        className={frame === 0 || frame2Failed ? 'h-full w-full object-contain' : 'hidden'}
        onLoad={onLoad}
        onError={onError}
      />
      {/* 第二帧失败时退化为静态展示第一帧，不触发整体降级 */}
      <img
        src={url2}
        alt=""
        aria-hidden
        className={frame === 1 && !frame2Failed ? 'h-full w-full object-contain' : 'hidden'}
        onError={() => setFrame2Failed(true)}
      />
      {!frame2Failed && (
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-label={paused ? '继续播放双帧示范' : '暂停双帧示范'}
          className="absolute top-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-md bg-black/55 text-white hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
        </button>
      )}
    </>
  )
}

/** 单视角媒体：按顺序尝试 sources，全部失败显示兜底 */
function DemoMedia({
  sources,
  label,
  exerciseName,
  active,
  onReady,
}: {
  sources: DemoSource[]
  label: string
  exerciseName: string
  /** false 时不发起请求（用于侧面分时加载） */
  active: boolean
  onReady?: () => void
}) {
  const [idx, setIdx] = useState(0)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  const onError = () => {
    if (idx < sources.length - 1) {
      setIdx((i) => i + 1)
      setLoading(true)
    } else {
      setFailed(true)
      setLoading(false)
      onReady?.()
    }
  }

  const markReady = () => {
    if (!loading) return
    setLoading(false)
    onReady?.()
  }

  const source = sources[idx]
  const timeoutMs = source?.type === 'video' ? DEMO_VIDEO_TIMEOUT_MS : DEMO_SOURCE_TIMEOUT_MS

  // 超时强制降级：弱网/404 挂起时不必等浏览器 error；加载成功后 loading=false 清掉计时
  useEffect(() => {
    if (!active || failed || !loading) return
    const timer = setTimeout(() => onError(), timeoutMs)
    return () => clearTimeout(timer)
    // 仅在当前源尝试期间计时；成功/失败都会改 loading/failed 从而清掉
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: tick per source attempt
  }, [active, idx, failed, loading, timeoutMs, sources.length])

  if (!active) {
    return (
      <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-muted">
        <div className="absolute inset-0 flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
        <span className="absolute top-1.5 left-1.5 rounded-md bg-black/55 px-1.5 py-0.5 text-xs font-medium text-white">
          {label}
        </span>
      </div>
    )
  }

  const poster = source.type === 'video' ? pickVideoPoster(sources) : undefined
  // 有 poster 时首帧已可见，不再盖一层转圈抢视觉
  const showSpinner = loading && !failed && !poster

  return (
    <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-muted">
      {/* 视频没有可用首帧时用图标占位，弱网下不再是纯黑块加转圈 */}
      {source.type === 'video' && !poster && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
          <CirclePlay className="h-10 w-10 text-muted-foreground" />
        </div>
      )}
      {showSpinner && (
        <div className="absolute inset-0 flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}
      {failed ? (
        <div className="flex flex-col items-center gap-2 p-4 text-center text-xs text-muted-foreground">
          <ImageOff className="h-6 w-6" />
          <span>加载失败</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setFailed(false)
              setIdx(0)
              setLoading(true)
            }}
          >
            <RotateCcw className="mr-1 h-3.5 w-3.5" /> 点击重试
          </Button>
        </div>
      ) : source.type === 'video' ? (
        <video
          key={source.url}
          src={source.url}
          poster={poster}
          className="h-full w-full object-contain"
          autoPlay
          loop
          muted
          playsInline
          controls
          preload="auto"
          onLoadedData={markReady}
          onCanPlay={markReady}
          onError={onError}
        />
      ) : source.url2 ? (
        <AnimatedImg
          key={source.url}
          url={source.url}
          url2={source.url2}
          alt={`${exerciseName} ${label}示范`}
          onLoad={markReady}
          onError={onError}
        />
      ) : (
        <img
          key={source.url}
          src={source.url}
          alt={`${exerciseName} ${label}示范`}
          className="h-full w-full object-contain"
          onLoad={markReady}
          onError={onError}
        />
      )}
      <span className="pointer-events-none absolute top-1.5 left-1.5 rounded-md bg-black/55 px-1.5 py-0.5 text-xs font-medium text-white">
        {label}
      </span>
    </div>
  )
}

export default function ExerciseDemoButton({ exerciseName, demo }: Props) {
  const [open, setOpen] = useState(false)
  const [sideActive, setSideActive] = useState(false)
  const [frontLabel, sideLabel] = demo.mediaLabels ?? ['正面', '侧面']
  const isApprox = frontLabel.includes('近似') || sideLabel.includes('近似')

  // 打开后延迟启动侧面，把首段带宽留给正面；关闭时在 onOpenChange 复位
  useEffect(() => {
    if (!open) return
    const timer = setTimeout(() => setSideActive(true), DEMO_SIDE_DEFER_MS)
    return () => clearTimeout(timer)
  }, [open])

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setSideActive(false)
      }}
    >
      <DialogTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          className="h-10 w-10 shrink-0 text-orange-600 hover:bg-orange-100 hover:text-orange-700 dark:text-orange-400 dark:hover:bg-orange-500/15 dark:hover:text-orange-300"
          title="查看标准动作示范"
          aria-label={`查看 ${exerciseName} 标准动作示范`}
          onClick={(e) => e.stopPropagation()}
        >
          <CirclePlay className="h-[18px] w-[18px]" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <div className="flex items-center gap-2 pr-8">
            <DialogTitle>{exerciseName}</DialogTitle>
            <Badge className="border-emerald-200 bg-emerald-500/15 text-emerald-700 dark:border-emerald-500/30 dark:text-emerald-300">
              {demo.level}
            </Badge>
          </div>
          <DialogDescription>
            {demo.mediaLabels
              ? `${frontLabel} + ${sideLabel} 两段示范，跟着节奏做，动作质量比数量更重要`
              : '正面 + 侧面双视角示范，跟着节奏做，动作质量比数量更重要'}
          </DialogDescription>
        </DialogHeader>

        {isApprox && (
          <div
            role="note"
            className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
            <span>当前视频为同肌群近似替代动作，具体器械与动作轨迹请以下方文字步骤为准。</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <DemoMedia
            sources={demo.front}
            label={frontLabel}
            exerciseName={exerciseName}
            active={open}
            onReady={() => setSideActive(true)}
          />
          <DemoMedia
            sources={demo.side}
            label={sideLabel}
            exerciseName={exerciseName}
            active={open && sideActive}
          />
        </div>

        <ol className="space-y-2.5">
          {demo.steps.map((step, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-600 text-xs font-semibold text-white">
                {i + 1}
              </span>
              <span className="pt-0.5 text-sm text-muted-foreground">{step}</span>
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  )
}
