/**
 * Supabase 免费版保活探针（零依赖，Node 内置 fetch，CI 用 Node 22）。
 * 与旧的 curl 只读探针不同：这里每 6 小时往专用心跳表 keepalive_ping 真实 upsert 一行，
 * 给官方「过去一周数据库活动」口径制造真实的写入活动——提高概率，不是保证
 * （口径说明见 .github/workflows/keepalive.yml；方案见 docs/2026-12-11-keepalive-heartbeat-plan.md）。
 * 需要环境变量：SUPABASE_URL（或 VITE_SUPABASE_URL）、SUPABASE_ANON_KEY（或 VITE_SUPABASE_ANON_KEY）。
 */
import { pathToFileURL } from 'node:url'

/** 去掉所有空白字符（沿用旧逻辑：手工粘贴的 secret 可能带换行/空格） */
function stripWhitespace(value) {
  return (value ?? '').toString().replace(/\s+/g, '')
}

/** 安全解析 JSON；响应正文可能是 HTML 或空，解析失败返回 undefined */
function parseJsonSafe(text) {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** 提取服务端 JSON 的 message 字段（若有），拼进错误行帮助定位 */
function serverMessage(text) {
  const payload = parseJsonSafe(text)
  return typeof payload?.message === 'string' && payload.message
    ? `，服务端消息：${payload.message}`
    : ''
}

/** 取错误根因：Node 内置 fetch 会把 DNS / TLS 失败包成 TypeError: fetch failed，真正原因在 err.cause */
function errorReason(err) {
  if (err instanceof Error) {
    return err.cause?.message ?? err.message ?? String(err)
  }
  return String(err)
}

/** 统一构造「请求没发出去」的报错行：DNS / TLS 失败大概率是项目已被自动暂停 */
function unreachableLine(step, reason) {
  const extra = step === '心跳写入' ? '，并在 SQL Editor 执行 app/supabase/schema.sql 末尾心跳表段' : ''
  return `::error::${step}请求未发出（${reason}）：Supabase 项目很可能已被自动暂停，请到 Dashboard 点 Resume${extra}后重跑`
}

/**
 * 保活主流程：三步顺序执行，任一步失败即短路返回。
 * ① 往 keepalive_ping upsert 一行并读回校验 —— 成败主判据（真实的数据库写入活动）
 * ② 带 apikey 查真实业务表 user_data —— 沿用旧主判据，验证 REST 链路
 * ③ /auth/v1/health 诊断 —— 不作成败判据，异常只给 ::warning::
 * @param {object} options
 * @param {string} options.url - Supabase 项目地址（可含空白，内部会去除所有空白字符）
 * @param {string} options.key - anon key（可含空白，内部会去除所有空白字符）
 * @param {string} options.runId - 本次运行标识，写入 keepalive_ping.run_id
 * @param {typeof fetch} [options.fetchImpl] - 可注入的 fetch 实现（单测用），默认 globalThis.fetch
 * @param {number} [options.timeoutMs] - 单个请求的超时毫秒数，默认 30000
 * @returns {Promise<{ ok: boolean, lines: string[] }>} lines 逐行打印：✅ 成功 / ::error:: 失败 / ::warning:: 诊断
 */
export async function runKeepalive({ url, key, runId, fetchImpl = globalThis.fetch, timeoutMs = 30000 }) {
  const lines = []
  const cleanUrl = stripWhitespace(url).replace(/\/$/, '')
  const cleanKey = stripWhitespace(key)

  if (!cleanUrl || !cleanKey) {
    lines.push('::error::缺少 VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY secrets（与 Pages 部署共用），无法保活')
    return { ok: false, lines }
  }

  // URL 随前端 bundle 本来就公开，打印主机便于排查；anon key 不打印
  let origin = cleanUrl
  try {
    origin = new URL(cleanUrl).origin
  } catch {
    // 非法 URL 不在此处理，交由后续 fetch 报错
  }
  lines.push(`目标端点: ${origin}`)

  // —— 步骤 ①：写心跳（真实数据库写入活动）——
  let heartbeatRes
  let heartbeatText
  try {
    heartbeatRes = await fetchImpl(`${cleanUrl}/rest/v1/keepalive_ping?on_conflict=id`, {
      method: 'POST',
      headers: {
        apikey: cleanKey,
        Authorization: `Bearer ${cleanKey}`,
        'Content-Type': 'application/json',
        // merge-duplicates = insert … on conflict do update；return=representation 用于读回校验
        Prefer: 'resolution=merge-duplicates,return=representation',
      },
      body: JSON.stringify([{ id: 1, run_id: runId, pinged_at: new Date().toISOString() }]),
      signal: AbortSignal.timeout(timeoutMs),
    })
    // AbortSignal.timeout 同样管正文读取：响应头到了但正文读不完时 text() 会 reject，一并纳入失败分类
    heartbeatText = await heartbeatRes.text()
  } catch (err) {
    lines.push(unreachableLine('心跳写入', errorReason(err)))
    return { ok: false, lines }
  }

  if (heartbeatRes.status === 401) {
    lines.push(`::error::心跳写入返回 401：apikey 未被接受，VITE_SUPABASE_ANON_KEY 可能已轮换或填错，保活已失效${serverMessage(heartbeatText)}`)
    return { ok: false, lines }
  }
  if (heartbeatRes.status === 403) {
    lines.push(`::error::心跳写入返回 403：多为 anon 缺 RLS 策略（PostgREST code 42501），请在 SQL Editor 执行 app/supabase/schema.sql 末尾的心跳表段${serverMessage(heartbeatText)}`)
    return { ok: false, lines }
  }
  if (heartbeatRes.status === 404) {
    lines.push(`::error::心跳写入返回 404：keepalive_ping 心跳表未建（PostgREST code PGRST205），请在 SQL Editor 执行 app/supabase/schema.sql 末尾的心跳表段${serverMessage(heartbeatText)}`)
    return { ok: false, lines }
  }
  if (heartbeatRes.status !== 200 && heartbeatRes.status !== 201) {
    lines.push(`::error::心跳写入返回 HTTP ${heartbeatRes.status}，链路异常${serverMessage(heartbeatText)}。若项目已暂停，请到 Supabase Dashboard 点 Resume 后重跑`)
    return { ok: false, lines }
  }

  // 读回校验：Prefer return=representation 应返回长度 1 的数组且内容与写入一致
  // （返回 [] 多为缺 "anon read heartbeat" select 策略）
  const rows = parseJsonSafe(heartbeatText)
  const readbackOk =
    Array.isArray(rows) && rows.length === 1 && rows[0]?.id === 1 && rows[0]?.run_id === runId
  if (!readbackOk) {
    lines.push(`::error::心跳写入返回 HTTP ${heartbeatRes.status} 但读回校验不过：期望长度 1 的数组且 id=1、run_id=${runId}，实际「${heartbeatText.slice(0, 200)}」（返回 [] 多为缺 select 策略，请重执行 schema.sql 心跳表段）`)
    return { ok: false, lines }
  }
  lines.push(`✅ 心跳已写入（HTTP ${heartbeatRes.status}，run_id=${runId}）`)

  // —— 步骤 ②：查业务表（沿用旧主判据，验证 Kong → PostgREST → Postgres 整条链路）——
  let restRes
  try {
    restRes = await fetchImpl(`${cleanUrl}/rest/v1/user_data?select=user_id&limit=1`, {
      headers: {
        apikey: cleanKey,
        Authorization: `Bearer ${cleanKey}`,
      },
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (err) {
    lines.push(unreachableLine('业务表查询', errorReason(err)))
    return { ok: false, lines }
  }
  if (restRes.status === 401) {
    lines.push('::error::业务表查询返回 401：apikey 未被接受，VITE_SUPABASE_ANON_KEY 可能已轮换或填错，保活已失效')
    return { ok: false, lines }
  }
  if (restRes.status !== 200) {
    lines.push(`::error::业务表查询返回 HTTP ${restRes.status}，链路异常。若项目已暂停，请到 Supabase Dashboard 点 Resume 后重跑`)
    return { ok: false, lines }
  }
  lines.push('✅ REST 链路正常（HTTP 200，/rest/v1/user_data）')

  // —— 步骤 ③：GoTrue 健康检查，同样必须带 apikey；只作诊断不作成败判据 ——
  try {
    const healthRes = await fetchImpl(`${cleanUrl}/auth/v1/health`, {
      headers: { apikey: cleanKey },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (healthRes.status === 200) {
      lines.push('✅ /auth/v1/health 正常（HTTP 200）')
    } else {
      lines.push(`::warning::/auth/v1/health 返回 HTTP ${healthRes.status}（不影响保活判定，仅供排查参考）`)
    }
  } catch (err) {
    lines.push(`::warning::/auth/v1/health 请求未发出（${err instanceof Error ? err.message : String(err)}），不影响保活判定，仅供排查参考`)
  }

  lines.push('ℹ️ 绿色只代表本次活动已记录，不能保证项目不被暂停；收到 Supabase 预警邮件后，请打开一次 Dashboard')
  return { ok: true, lines }
}

// —— CLI 入口：仅当本文件被直接执行时运行（两边转小写比较，兼容 Windows 盘符大小写）——
const cliEntry = process.argv[1] ? pathToFileURL(process.argv[1]).href.toLowerCase() : ''
if (cliEntry === import.meta.url.toLowerCase()) {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || ''
  const key = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || ''
  const runId = `${process.env.GITHUB_RUN_ID ?? 'local'}-${Date.now().toString(36)}`
  const { ok, lines } = await runKeepalive({ url, key, runId })
  for (const line of lines) console.log(line)
  process.exitCode = ok ? 0 : 1
}
