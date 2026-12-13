# 修复 CI e2e `/__reset` 偶发 ECONNRESET 方案

> 日期：2026-12-13  
> 分支：`fix/e2e-mock-keepalive-reset`（基于最新 `main` `003a52e`）  
> 来源：[main CI 48996883509](https://github.com/Craftr-X/fitnessWeb/actions/runs/48996883509) 在合并 PR #72 后 `e2e` 失败，阻断 `deploy`

---

## 一、目标与问题背景

合并 PR #72 后，`main` 上 CI 的 `check` 全绿（lint / types / 496 单测 / build），但 `e2e` 在 `@smoke` 第 2/3 轮失败，`deploy` 被跳过。页面上的 Vitest 摘要来自已通过的 `check` job，不是这次失败原因。

失败点：

- 用例：`e2e/core-flows.spec.ts`「768px 平板：动作替换（零重叠）+ 负重记组 + 体重增删 + 退出登录 @smoke」
- 栈：`core-flows.spec.ts:9` → `helpers.ts` 的 `resetBackend()` → `POST http://127.0.0.1:54321/__reset`
- 错误：`apiRequestContext.post: socket hang up (ECONNRESET)`
- 第 1/3 轮 6 条全过；第 2 轮仅第 1 条失败，随后 5 条继续通过
- 失败截图 / error-context 显示用例正文已走完退出登录，回到 Auth 页；失败发生在 `afterEach` 的 `/__reset`

这不是示范视频改动引入的功能回归。PR 分支 CI（[48996390622](https://github.com/Craftr-X/fitnessWeb/actions/runs/48996390622)）当时是绿的，属于基础设施偶发。

### 根因（已实证）

1. `app/e2e/mock-supabase.mjs` 使用 Node 默认 `http.Server`，`keepAliveTimeout` 为 5000ms。
2. Playwright 1.65.0 的 `APIRequestContext` 创建 `http.Agent({ keepAlive: true })`，**不设** `timeout`。Node 因此忽略服务端 `Keep-Alive: timeout=5`，空闲 socket 会留在池里直到服务端关闭。见 [microsoft/playwright#44007](https://github.com/microsoft/playwright/issues/44007)。
3. 该 smoke 用例的 `request` fixture 只在 `beforeEach` / `afterEach` 打 mock；正文请求走浏览器。第 1 条用例耗时约 5.9–6.5s，超过 5s keep-alive 窗口。`afterEach` 复用已被服务端关掉的 socket，得到 `ECONNRESET`。同轮后续用例耗时约 2.6–4.5s，落在窗口内，所以能继续通过。
4. 本地用同一 Playwright 1.65.0 复现官方 busy-loop 脚本：Node 20 与 Node 23 各 5/5 次 `read ECONNRESET`；对第二次请求加 `{ maxRetries: 1 }` 后恢复 200。CI runner 为 Node 22 + Ubuntu 26.04，更容易踩中该竞态。

---

## 二、改动点

1. **拉长 mock 空闲超时，覆盖单条 e2e 上限**（`app/e2e/mock-supabase.mjs`）
   - `server.listen(...)` 之前设置：
     - `server.keepAliveTimeout = 120_000`
     - `server.headersTimeout = 125_000`（Node 要求 `headersTimeout` > `keepAliveTimeout`）
   - 取值依据：Playwright 单测 `timeout: 60_000`，120s 覆盖「beforeEach 之后空闲一整条用例再 afterEach」；不把超时设为 `0`，避免调试时连接永不回收。
2. **控制面请求对 ECONNRESET 做一次传输层重试**（`app/e2e/helpers.ts`）
   - `resetBackend` / `setFault` / `cloudRows` / `waitForCloudSync` 的 `request.post` / `request.get` / `page.request.get` 增加 `{ maxRetries: 1 }`。
   - Playwright 只对 `ECONNRESET` 重试；`/__reset`、`/__fault`、`/__state` 均为幂等控制面，重试不会双写业务数据。
   - **不**改 `playwright.config.ts` 的 `retries: 0`。用例失败仍然直接红，不重跑整条用例。

---

## 三、边界（明确不做）

- 不升级 Playwright / Node，不改 GitHub Actions 工作流。
- 不把 `@smoke` 改成 `--repeat-each`，不减少 CI「连跑 3 次」。
- 不给 Playwright 配置加全局 `retries`。
- 不改产品代码、同步逻辑、localStorage key、`fitupLocalKeys()`。
- 不把 6s 空等写进 `@smoke` 用例。
- 不借机修 `turnstile.test.tsx` 或其他无关 flake。

---

## 四、验收标准

- `cd app && npm run lint` 0 error
- `cd app && npm run test:types` 0 error
- `cd app && npm run test` 全部通过（本任务不新增单测，单测数保持 496 / 47 文件；README / TODO 口径不动）
- `cd app && VITE_SUPABASE_URL=https://placeholder.supabase.co VITE_SUPABASE_ANON_KEY=placeholder npm run build` 通过
- `cd app && npm run test:e2e` 连跑 3 次全部通过
- `cd app && npm run test:offline` 全部通过
- 回归：启动 mock 后，用 Playwright `request.newContext()` 对 `/__reset` 间隔 ≥ 6s 连打两次，第二次仍 200（允许本地无 busy-loop 时本就稳定；至少确认 keepAliveTimeout 已大于 5s）

---

## 五、实现顺序

1. 改 `mock-supabase.mjs` 超时
2. 改 `helpers.ts` 控制面 `maxRetries: 1`
3. 本地核对 `server.keepAliveTimeout` 已生效
4. 按角色分开提交：`fix:` 实现；如有注释/文档再 `docs:`
