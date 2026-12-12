import { useCallback, useEffect, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

export interface AuthState {
  user: User | null
  /** 首次会话恢复完成前为 true */
  loading: boolean
  /** 发送验证码到邮箱；返回 null 表示成功，返回字符串表示错误文案 */
  sendOtp: (email: string, captchaToken?: string) => Promise<string | null>
  /** 校验 6 位验证码；返回 null 表示成功且已登录，返回字符串表示错误文案 */
  verifyOtp: (email: string, token: string) => Promise<string | null>
  signOut: () => Promise<void>
}

/** 把 Supabase Auth 英文错误文案转为易懂的中文提示 */
export function mapAuthError(raw: string): string {
  const lower = raw.toLowerCase()
  if (/rate limit|too many requests|for security purposes/i.test(lower)) {
    return '请求过于频繁，请稍后再试'
  }
  if (/expired/i.test(lower)) {
    return '验证码已过期，请重新获取'
  }
  if (/invalid.*otp|token.*invalid|invalid login/i.test(lower)) {
    return '验证码不正确，请核对后重试'
  }
  if (/invalid.*email/i.test(lower)) {
    return '邮箱格式无效，请检查后重试'
  }
  if (/failed to fetch|network/i.test(lower)) {
    return '网络连接异常，请检查网络后重试'
  }
  return raw
}

/** Supabase Auth 会话状态 Hook（邮箱验证码 OTP 登录） */
export function useAuth(): AuthState {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(!!supabase)

  useEffect(() => {
    if (!supabase) return
    let mounted = true
    // getSession() reject 时也必须结束 loading，否则页面永久停在
    // App.tsx 的「正在恢复登录状态…」splash。finally 保证这条路径一定执行。
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (mounted) setUser(data.session?.user ?? null)
      })
      .catch(() => {
        if (mounted) setUser(null)
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return
      setUser(session?.user ?? null)
      setLoading(false)
    })
    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  const sendOtp = useCallback(
    async (email: string, captchaToken?: string): Promise<string | null> => {
      if (!supabase) return 'Supabase 未配置'
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: true,
          ...(captchaToken ? { captchaToken } : {}),
        },
      })
      return error ? mapAuthError(error.message) : null
    },
    [],
  )

  const verifyOtp = useCallback(
    async (email: string, token: string): Promise<string | null> => {
      if (!supabase) return 'Supabase 未配置'
      const { error } = await supabase.auth.verifyOtp({
        email,
        token,
        type: 'email',
      })
      return error ? mapAuthError(error.message) : null
    },
    [],
  )

  const signOut = useCallback(async () => {
    if (supabase) await supabase.auth.signOut()
  }, [])

  return { user, loading, sendOtp, verifyOtp, signOut }
}
