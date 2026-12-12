/**
 * runKeepalive 的类型声明：供单测 import 本目录的 keepalive.mjs 时获得类型
 * （脚本本体是零依赖 .mjs，不参与 tsc -b，类型从这里来）。
 */

export interface KeepaliveOptions {
  /** Supabase 项目地址（可含空白，函数内部会去除所有空白字符） */
  url: string
  /** anon key（可含空白，函数内部会去除所有空白字符） */
  key: string
  /** 本次运行标识，写入 keepalive_ping.run_id */
  runId: string
  /** 可注入的 fetch 实现（单测用），默认 globalThis.fetch */
  fetchImpl?: typeof fetch
  /** 单个请求的超时毫秒数，默认 30000 */
  timeoutMs?: number
}

export interface KeepaliveResult {
  /** 三步（含读回校验）是否全部成功；诊断步失败不影响 */
  ok: boolean
  /** 要逐行打印的输出：✅ 成功 / ::error:: 失败 / ::warning:: 诊断 */
  lines: string[]
}

export declare function runKeepalive(options: KeepaliveOptions): Promise<KeepaliveResult>
