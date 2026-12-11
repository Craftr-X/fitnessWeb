import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runKeepalive } from '../../scripts/keepalive.mjs'

/* ------------------------------------------------------------------ */
/* 假 fetch 基建：按 URL 子串路由三个端点，记录每次调用，绝不发真实请求   */
/* ------------------------------------------------------------------ */

const BASE = 'https://keepalive-test.supabase.co'
const ANON_KEY = 'anon-key-for-test'
const RUN_ID = 'test-run-001'

const HEARTBEAT_PATH = '/rest/v1/keepalive_ping?on_conflict=id'
const USER_DATA_PATH = '/rest/v1/user_data?select=user_id&limit=1'
const HEALTH_PATH = '/auth/v1/health'

/** 一次 fetch 调用的记录：请求地址与 init（method / headers / body） */
type Call = { url: string; init?: RequestInit }

/** 最小 Response 桩：runKeepalive 只读 status 与 text()，无需真实 Response */
function stubRes(status: number, body: string): Response {
  return { status, text: async () => body } as unknown as Response
}

/** 步骤 ① 成功响应体：长度 1 的数组且 id=1、run_id 与写入一致（读回校验通过） */
const HEARTBEAT_OK_BODY = JSON.stringify([
  { id: 1, run_id: RUN_ID, pinged_at: '2026-12-11T08:00:00.000Z' },
])

/**
 * 构造按 URL 子串路由的假 fetch；未命中任何路由直接抛错，
 * 防止某个端点漏配置时测试「静默通过」。
 */
function makeFetch(
  routes: Record<string, (call: Call) => Response>,
  calls: Call[],
): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, init })
    for (const [match, respond] of Object.entries(routes)) {
      if (url.includes(match)) return respond({ url, init })
    }
    throw new Error(`假 fetch 未配置该端点：${url}`)
  }) as typeof fetch
}

/** 三步全绿的路由表；overrides 可按端点覆盖（如 401、500、抛错） */
function allGreenRoutes(
  overrides: Record<string, (call: Call) => Response> = {},
): Record<string, (call: Call) => Response> {
  return {
    [HEARTBEAT_PATH]: () => stubRes(201, HEARTBEAT_OK_BODY),
    [USER_DATA_PATH]: () => stubRes(200, JSON.stringify([{ user_id: 'user-1' }])),
    [HEALTH_PATH]: () => stubRes(200, JSON.stringify({ version: 'test' })),
    ...overrides,
  }
}

/** 从记录里取请求头（实现传的是普通对象，兼容 Headers 实例以防万一） */
function headersOf(call: Call): Record<string, string> {
  const headers = call.init?.headers
  if (!headers) return {}
  if (typeof (headers as Headers).entries === 'function') {
    return Object.fromEntries((headers as Headers).entries())
  }
  return { ...(headers as Record<string, string>) }
}

/** 把全部输出行拼成一段文本，便于做「包含」断言 */
function joined(result: { lines: string[] }): string {
  return result.lines.join('\n')
}

/* ------------------------------------------------------------------ */
/* 用例：与方案 docs/2026-12-11-keepalive-heartbeat-plan.md §7.1 的     */
/* 12 类场景一一对应（注释里的「场景 N」即方案编号）                    */
/* ------------------------------------------------------------------ */
describe('runKeepalive（保活探针，注入假 fetch）', () => {
  it('场景 1 全链路成功：ok=true，POST 心跳表请求形态完整（地址/头/Prefer/体）', async () => {
    const calls: Call[] = []
    const result = await runKeepalive({
      url: BASE,
      key: ANON_KEY,
      runId: RUN_ID,
      fetchImpl: makeFetch(allGreenRoutes(), calls),
    })

    expect(result.ok).toBe(true)
    // 第一行是目标端点（origin 本来就随 bundle 公开），成功行带 ✅
    expect(result.lines[0]).toContain('目标端点')
    expect(joined(result)).toContain('✅')
    expect(joined(result)).toContain('心跳已写入')

    // 成功路径恰好发三次请求：心跳写入 → 业务表查询 → 健康检查
    expect(calls).toHaveLength(3)
    const [hb, rest, health] = calls
    // 步骤 ① 的请求形态
    expect(hb.url).toBe(`${BASE}${HEARTBEAT_PATH}`)
    expect(hb.init?.method).toBe('POST')
    const headers = headersOf(hb)
    expect(headers.apikey).toBe(ANON_KEY)
    expect(headers.Authorization).toBe(`Bearer ${ANON_KEY}`)
    expect(headers['Content-Type']).toBe('application/json')
    // upsert + 读回校验两个 Prefer 指令缺一不可
    expect(headers.Prefer).toContain('resolution=merge-duplicates')
    expect(headers.Prefer).toContain('return=representation')
    const body = JSON.parse(String(hb.init?.body)) as Array<{
      id: number
      run_id: string
      pinged_at: string
    }>
    expect(Array.isArray(body)).toBe(true)
    expect(body).toHaveLength(1)
    expect(body[0].id).toBe(1)
    expect(body[0].run_id).toBe(RUN_ID)
    expect(typeof body[0].pinged_at).toBe('string')
    // 超时控制：AbortSignal.timeout 已作为 signal 传入
    expect(hb.init?.signal).toBeDefined()

    // 步骤 ② 的请求形态：业务表查询同样带 apikey + Bearer
    expect(rest.url).toBe(`${BASE}${USER_DATA_PATH}`)
    expect(headersOf(rest).apikey).toBe(ANON_KEY)
    expect(headersOf(rest).Authorization).toBe(`Bearer ${ANON_KEY}`)

    // 步骤 ③ 的请求形态：诊断地址钉死（地址写错会落 ::warning:: 分支假通过），按方案只带 apikey
    expect(health.url).toBe(`${BASE}${HEALTH_PATH}`)
    expect(headersOf(health).apikey).toBe(ANON_KEY)

    // anon key 不得出现在任何输出行
    expect(joined(result)).not.toContain(ANON_KEY)
  })

  it('场景 2 步骤 ① fetch 抛错：ok=false，输出错误根因（err.cause 的 ENOTFOUND）并提示已被自动暂停、到 Dashboard 点 Resume', async () => {
    const calls: Call[] = []
    // Node 内置 fetch 把 DNS / TLS 失败包成 TypeError: fetch failed，真正原因在 err.cause
    const result = await runKeepalive({
      url: BASE,
      key: ANON_KEY,
      runId: RUN_ID,
      fetchImpl: makeFetch(
        {
          [HEARTBEAT_PATH]: () => {
            throw new TypeError('fetch failed', {
              cause: new Error('getaddrinfo ENOTFOUND ausxitbuuyiqhvzwomuw.supabase.co'),
            })
          },
        },
        calls,
      ),
    })

    expect(result.ok).toBe(false)
    const out = joined(result)
    // errorReason 提取 err.cause?.message，根因必须可见（只看到 fetch failed 会误导排查）
    expect(out).toContain('ENOTFOUND')
    expect(out).toContain('已被自动暂停')
    expect(out).toContain('Resume')
  })

  it('场景 3 心跳写入 401：ok=false，指向 apikey（可能已轮换或填错）', async () => {
    const calls: Call[] = []
    const result = await runKeepalive({
      url: BASE,
      key: ANON_KEY,
      runId: RUN_ID,
      fetchImpl: makeFetch(
        { [HEARTBEAT_PATH]: () => stubRes(401, JSON.stringify({ message: 'Invalid API key' })) },
        calls,
      ),
    })

    expect(result.ok).toBe(false)
    const out = joined(result)
    expect(out).toContain('401')
    expect(out).toContain('apikey')
  })

  it('场景 4 心跳写入 403：ok=false，指向 schema.sql（多为缺 RLS 策略）', async () => {
    const calls: Call[] = []
    const result = await runKeepalive({
      url: BASE,
      key: ANON_KEY,
      runId: RUN_ID,
      fetchImpl: makeFetch(
        {
          [HEARTBEAT_PATH]: () =>
            stubRes(403, JSON.stringify({ message: 'permission denied for table keepalive_ping' })),
        },
        calls,
      ),
    })

    expect(result.ok).toBe(false)
    const out = joined(result)
    expect(out).toContain('403')
    expect(out).toContain('schema.sql')
  })

  it('场景 5 心跳写入 404：ok=false，同时提到 keepalive_ping 与 schema.sql（心跳表未建）', async () => {
    const calls: Call[] = []
    const result = await runKeepalive({
      url: BASE,
      key: ANON_KEY,
      runId: RUN_ID,
      fetchImpl: makeFetch(
        {
          [HEARTBEAT_PATH]: () =>
            stubRes(
              404,
              JSON.stringify({
                message: 'Could not find the table \'public.keepalive_ping\' in the schema cache',
                code: 'PGRST205',
              }),
            ),
        },
        calls,
      ),
    })

    expect(result.ok).toBe(false)
    const out = joined(result)
    expect(out).toContain('404')
    expect(out).toContain('keepalive_ping')
    expect(out).toContain('schema.sql')
  })

  it('场景 6 心跳写入 201 但正文 []：读回校验不过，ok=false', async () => {
    const calls: Call[] = []
    const result = await runKeepalive({
      url: BASE,
      key: ANON_KEY,
      runId: RUN_ID,
      fetchImpl: makeFetch({ [HEARTBEAT_PATH]: () => stubRes(201, '[]') }, calls),
    })

    expect(result.ok).toBe(false)
    expect(joined(result)).toContain('读回')
  })

  it('场景 7 心跳写入 201 但 run_id 不匹配：读回校验不过，ok=false', async () => {
    const calls: Call[] = []
    const result = await runKeepalive({
      url: BASE,
      key: ANON_KEY,
      runId: RUN_ID,
      fetchImpl: makeFetch(
        {
          [HEARTBEAT_PATH]: () =>
            stubRes(
              201,
              JSON.stringify([{ id: 1, run_id: 'someone-elses-run', pinged_at: '2026-12-11T08:00:00.000Z' }]),
            ),
        },
        calls,
      ),
    })

    expect(result.ok).toBe(false)
    // 读回不一致时不能输出成功行，也不能走到步骤 ②③
    expect(joined(result)).not.toContain('✅')
    expect(calls).toHaveLength(1)
  })

  it('场景 8 步骤 ① 成功、步骤 ② 401：ok=false，业务表错误行含 401', async () => {
    const calls: Call[] = []
    const result = await runKeepalive({
      url: BASE,
      key: ANON_KEY,
      runId: RUN_ID,
      fetchImpl: makeFetch(
        allGreenRoutes({ [USER_DATA_PATH]: () => stubRes(401, JSON.stringify({ message: 'Invalid API key' })) }),
        calls,
      ),
    })

    expect(result.ok).toBe(false)
    const out = joined(result)
    expect(out).toContain('401')
    // 步骤 ① 已成功写入心跳，诊断步不应再跑
    expect(calls).toHaveLength(2)
  })

  it('场景 9 步骤 ③ /auth/v1/health 500：不影响成败（ok=true），输出 ::warning::', async () => {
    const calls: Call[] = []
    const result = await runKeepalive({
      url: BASE,
      key: ANON_KEY,
      runId: RUN_ID,
      fetchImpl: makeFetch(allGreenRoutes({ [HEALTH_PATH]: () => stubRes(500, '<html>boom</html>') }), calls),
    })

    expect(result.ok).toBe(true)
    expect(joined(result)).toContain('::warning::')
    expect(joined(result)).toContain('✅')
  })

  it('场景 10 url 或 key 为空报「缺少」；带空白的合法值去空白后成功', async () => {
    const calls: Call[] = []

    const missingUrl = await runKeepalive({
      url: '   ',
      key: ANON_KEY,
      runId: RUN_ID,
      fetchImpl: makeFetch(allGreenRoutes(), calls),
    })
    expect(missingUrl.ok).toBe(false)
    expect(joined(missingUrl)).toContain('缺少')

    const missingKey = await runKeepalive({
      url: BASE,
      key: '',
      runId: RUN_ID,
      fetchImpl: makeFetch(allGreenRoutes(), calls),
    })
    expect(missingKey.ok).toBe(false)
    expect(joined(missingKey)).toContain('缺少')

    // 手工粘贴的 secret 可能带换行/空格：全部空白字符被去除后正常请求
    const trimmed = await runKeepalive({
      url: `${BASE} `,
      key: ` ${ANON_KEY} `,
      runId: RUN_ID,
      fetchImpl: makeFetch(allGreenRoutes(), calls),
    })
    expect(trimmed.ok).toBe(true)
    const successCall = calls[calls.length - 3]
    expect(successCall.url).toBe(`${BASE}${HEARTBEAT_PATH}`)
    expect(successCall.url).not.toMatch(/\s/)
    expect(headersOf(successCall).apikey).toBe(ANON_KEY)
  })

  it('场景 11 CLI 直跑且环境无 Supabase 变量：退出码 1，输出含「缺少」', () => {
    // 剔除所有含 SUPABASE 的变量（含 vitest.config 注入的两个 VITE_ 占位值）
    const env: NodeJS.ProcessEnv = { ...process.env }
    for (const name of Object.keys(env)) {
      if (name.includes('SUPABASE')) delete env[name]
    }
    const appDir = resolve(import.meta.dirname, '../..')
    const run = spawnSync(process.execPath, ['scripts/keepalive.mjs'], {
      cwd: appDir,
      env,
      encoding: 'utf8',
    })
    expect(run.status).toBe(1)
    expect(`${run.stdout}${run.stderr}`).toContain('缺少')
  })

  it('场景 12 失败短路：步骤 ① 失败后不再发出步骤 ②③ 的请求', async () => {
    const calls: Call[] = []
    const result = await runKeepalive({
      url: BASE,
      key: ANON_KEY,
      runId: RUN_ID,
      fetchImpl: makeFetch(
        {
          [HEARTBEAT_PATH]: () => stubRes(403, JSON.stringify({ message: 'permission denied' })),
          [USER_DATA_PATH]: () => stubRes(200, '[]'),
          [HEALTH_PATH]: () => stubRes(200, '{}'),
        },
        calls,
      ),
    })

    expect(result.ok).toBe(false)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toContain('keepalive_ping')
    expect(joined(result)).not.toContain('✅')
  })
})
