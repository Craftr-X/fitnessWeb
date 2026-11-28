import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hasLocalAuthHistory } from '@/lib/authHistory'
import { LS_KEYS } from '@/lib/store'

/**
 * 隐私模式模拟：对 localStorage 的任何访问（读 key、枚举、取长度）都抛 SecurityError。
 * 用于验证 hasLocalAuthHistory 的异常兜底：一律返回 false，不向上抛。
 */
function stubThrowingLocalStorage(): void {
  const boom = (): never => {
    throw new Error('SecurityError: 模拟隐私模式下 localStorage 被禁用')
  }
  vi.stubGlobal('localStorage', {
    get length(): number {
      return boom()
    },
    key: (): string | null => boom(),
    getItem: (): string | null => boom(),
    setItem: () => boom(),
    removeItem: () => boom(),
    clear: () => boom(),
  })
}

describe('hasLocalAuthHistory（本机登录痕迹判定）', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('空 storage：无任何 key → false（全新用户）', () => {
    // 前置自检：确保夹具真的干净，断言才有意义
    expect(localStorage.length).toBe(0)
    expect(hasLocalAuthHistory()).toBe(false)
  })

  it('存在任一 sb- 前缀 key（Supabase session 存储）→ true（回头客）', () => {
    localStorage.setItem('sb-test-auth-token', JSON.stringify({ access_token: 't' }))
    expect(hasLocalAuthHistory()).toBe(true)
  })

  it.each(['sb-abc123-auth-token', 'sb-abc123-auth-token-code-verifier', 'sb-refreshtoken'])(
    '多种 sb- key 变体：%s → true',
    (key) => {
      localStorage.clear()
      localStorage.setItem(key, 'x')
      expect(hasLocalAuthHistory()).toBe(true)
    },
  )

  it.each(Object.values(LS_KEYS))('旧版迁移 key %s 存在 → true（老用户）', (key) => {
    localStorage.clear()
    localStorage.setItem(key, 'x')
    expect(hasLocalAuthHistory()).toBe(true)
  })

  it('只有无关 key（非 sb- 前缀、非 LS_KEYS）不误判 → false', () => {
    // fitup:u:<id> 是 per-user 缓存，方案 §2：登录前 userId 不可查，不算本机登录证据；
    // 其余 fitup:* 杂项 key 也不在 LS_KEYS 清单内，不得按前缀误匹配
    localStorage.setItem('unrelated:key', 'x')
    localStorage.setItem('fitup:u:user-1', '{}')
    localStorage.setItem('fitup:not-in-ls-keys', 'x')
    expect(hasLocalAuthHistory()).toBe(false)
  })

  it('localStorage 访问抛异常（隐私模式）→ false 兜底，不抛错', () => {
    stubThrowingLocalStorage()
    expect(hasLocalAuthHistory()).toBe(false)
  })
})
