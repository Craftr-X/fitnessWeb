import { format } from 'date-fns'

/** 解析 yyyy-MM-dd 为本地零点 Date；非法字符串返回 null */
export function parseLocalDate(str: string | undefined | null): Date | null {
  if (!str || typeof str !== 'string') return null
  const d = new Date(`${str}T00:00:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

/** 安全格式化 yyyy-MM-dd；非法时回退 fallback（默认原串或 '—'） */
export function formatLocalDate(
  str: string | undefined | null,
  pattern: string,
  fallback?: string,
): string {
  const d = parseLocalDate(str)
  if (d) return format(d, pattern)
  if (fallback !== undefined) return fallback
  return typeof str === 'string' && str.length > 0 ? str : '—'
}
