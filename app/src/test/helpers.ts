import { vi } from 'vitest'

/**
 * 隐私模式模拟：对 localStorage 的任何访问（读 key、枚举、取长度）都抛 SecurityError。
 * 用于验证 localStorage 只读兜底逻辑（如 hasLocalAuthHistory 的异常路径）：
 * 访问抛错时被测方应自行 try/catch 兜底，而不是向上抛。
 *
 * 用 vi.stubGlobal 挂载；测试在 afterEach 里调 vi.unstubAllGlobals() 即可恢复原状。
 * （与 e2e/helpers.ts 同为跨测试文件共享夹具：e2e 侧先例，vitest 侧跟随。）
 */
export function stubThrowingLocalStorage(): void {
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
