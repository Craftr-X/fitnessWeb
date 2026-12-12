import { LS_KEYS } from '@/lib/store'

/**
 * 判定本机是否有登录痕迹（登录页新老用户文案区分用）：
 * - 任一 `sb-` 前缀 key：Supabase-js 自己写的 session 存储，本机曾登录且未显式登出就存在；
 * - 任一 `LS_KEYS` 旧版迁移 key（store.ts，账号体系上线前的老用户痕迹）。
 * 命中任一即视为「老用户」（标题「欢迎回来」）；否则视为新用户（「欢迎来到 FitUp」）。
 *
 * 约束：本函数只读现有 key，不写入任何新 localStorage / sessionStorage key，
 * 也不触碰 `fitupLocalKeys()` 的删除权。
 */
export function hasLocalAuthHistory(): boolean {
  try {
    const legacyKeys = new Set<string>(Object.values(LS_KEYS))
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key) continue
      // 精确匹配旧版 key，不做 fitup: 前缀模糊匹配（per-user 缓存 fitup:u:<id> 登录前不可查，不算证据）
      if (key.startsWith('sb-') || legacyKeys.has(key)) return true
    }
    return false
  } catch {
    // 隐私模式/禁用存储下访问 localStorage 会抛异常：一律返回 false，退化为新用户文案，无害
    return false
  }
}
