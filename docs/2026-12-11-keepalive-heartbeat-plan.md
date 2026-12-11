# 方案：Keep-alive 加固——每 6 小时真实写入心跳表

> 日期：2026-12-11 · 分支：`fix/keepalive-heartbeat` · 来源：2026-12-05 前后 Supabase 项目被自动暂停，Keep-alive 自 12-06 起连续失败 · **PR #70（已合并，CI check 首跑遇 turnstile 偶发转红、重跑全绿）**

## 1. 目标

把保活任务从「每天 1 次匿名只读请求」改成「每 6 小时往专用心跳表真实写入 1 行」，让免费版项目尽量达到 Supabase「过去一周数据库活动足够」的口径；同时让任务在配置不全时报出可操作的错误，并补上单测。

**先说清楚：这是提高概率，不是保证。** 官方只承诺「每天几次请求通常够，但不保证」，付费计划才保证不暂停。

## 2. 关键事实（已实证）

- **现有任务机制上没坏**：11-28 之后连续成功 6 次，最后一次 12-05 16:39（北京时间）；12-06 起 `curl` 返回 `000`（[最近一次失败](https://github.com/Craftr-X/fitnessWeb/actions/runs/48574118965)）。项目域名在 Google / Cloudflare 公共 DNS 上均为 NXDOMAIN，即已暂停。
- **时间线**：暂停发生在最后一次开发（11-28）之后 7 天，只读请求没有重置计时。
- **官方现行规则**（[Project Pausing](https://supabase.com/docs/guides/platform/free-project-pausing)、[KB FAQ](https://supabase.com/kb/faqs/platform/free-project-pausing)）：过去一周「用户数据库活动」不足就暂停，门槛未公开；原文「While you may be actively using the project, it's possible that usage is not enough to exclude it from automatic pausing」「A few requests a day is usually enough … though that isn't a guarantee」；暂停前约一周给 owner 发预警邮件，收到后打开 Dashboard 或增加活动可阻止；付费项目不暂停。
- `keepalive.yml` 注释里的「连续 7 天无 API 活动即触发」是旧口径，不成立。
- **仓库现状**：secrets 只有 `VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`（`sb_publishable_` 开头）；`schema.sql` 需手动在 SQL Editor 执行；vitest 只跑 `src/test/**/*.test.{ts,tsx}`，且 `tsconfig.app.json` 排除了 `src/test`（测试不参与 `tsc -b`）；ESLint 只管 ts/tsx；`app/scripts/mirror-demos.mjs` 是零依赖 Node 脚本的先例。

## 3. 改动点

### 3.1 数据库：新增心跳表（`app/supabase/schema.sql` 末尾追加，整段可重复执行）

```sql
-- ── 保活心跳表（2026-12 新增；老项目只需执行本段，整段可重复执行）──
-- GitHub Actions 的 Keep-alive 每 6 小时用 anon key 往这张表 upsert 一行，
-- 给 Supabase 免费版项目制造真实的数据库写入活动（口径说明见 .github/workflows/keepalive.yml）。
-- 单行表、不含任何用户数据：anon 可读可写这一行，其余角色无权限。
create table if not exists public.keepalive_ping (
  id smallint primary key check (id = 1),
  run_id text not null,
  pinged_at timestamptz not null default now()
);

alter table public.keepalive_ping enable row level security;

-- upsert = insert … on conflict do update：insert、update 各需一条策略；
-- Prefer: return=representation 的读回校验还需要 select 策略。
drop policy if exists "anon read heartbeat" on public.keepalive_ping;
create policy "anon read heartbeat" on public.keepalive_ping
  for select to anon using (true);

drop policy if exists "anon insert heartbeat" on public.keepalive_ping;
create policy "anon insert heartbeat" on public.keepalive_ping
  for insert to anon with check (true);

drop policy if exists "anon update heartbeat" on public.keepalive_ping;
create policy "anon update heartbeat" on public.keepalive_ping
  for update to anon using (true);
```

- 单行表，主键固定为 1（`check (id = 1)`），没有用户数据。
- 老项目**只执行这一段**，不要整份重跑：前面的 `create policy "users manage own row"` 不可重复执行，会在中途报错。
- `drop policy if exists` + `create policy` 让本段可重复执行；SQL Editor 把一次提交包在一个事务里，重建策略不会出现空窗。

### 3.2 探针脚本：新增 `app/scripts/keepalive.mjs`（零依赖，Node 内置 fetch）+ `keepalive.d.mts`

导出一个可注入 `fetch` 的函数，CLI 入口只在被直接执行时运行：

```js
export async function runKeepalive({ url, key, runId, fetchImpl = globalThis.fetch, timeoutMs = 30000 })
  // → { ok: boolean, lines: string[] }
```

- `lines` 是要打印的输出行：成功行以 `✅` 开头，错误行以 `::error::` 开头，诊断行以 `::warning::` 开头。
- `url` / `key` 为空 → `ok: false` 并输出「缺少 VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY secrets」；非空则去掉所有空白字符再用（沿用现有逻辑：手工粘贴的 secret 可能带换行）。实现裁决（2026-12-11 审阅回填）：**先裁空白再判空——纯空白的 secret 按缺失处理（报「缺少」），而不是先判空再裁空白**。
- 每个请求用 `AbortSignal.timeout(timeoutMs)`；只读响应的 `status` 和 `text()`（正文可能是 HTML，`JSON.parse` 要 try/catch）。
- 第一行输出 `目标端点: <origin>`（URL 随前端 bundle 本来就公开；key 不打印）。
- CLI 入口：仅当 `pathToFileURL(process.argv[1]).href` 与 `import.meta.url` 相等时执行（两边都转小写比较，兼容 Windows 盘符大小写）；环境变量读 `SUPABASE_URL` / `VITE_SUPABASE_URL` 与 `SUPABASE_ANON_KEY` / `VITE_SUPABASE_ANON_KEY`（与 `mirror-demos.mjs` 同一套命名）；`runId` 取 `${GITHUB_RUN_ID ?? 'local'}-${Date.now().toString(36)}`；逐行打印后 `process.exitCode = ok ? 0 : 1`。
- `keepalive.d.mts` 声明 `runKeepalive` 的入参与返回类型，供单测导入时有类型。

**步骤与错误分类**（任一步失败即停止并返回 `ok: false`）：

| 步骤 | 请求 | 成功 | 失败时该行必须包含 |
|---|---|---|---|
| ① 写心跳 | `POST {url}/rest/v1/keepalive_ping?on_conflict=id`，头 `apikey`、`Authorization: Bearer`、`Content-Type: application/json`、`Prefer: resolution=merge-duplicates,return=representation`，体 `[{ id: 1, run_id: runId, pinged_at: <ISO 时间> }]` | 状态 200/201，且正文是长度 1 的数组、`id === 1`、`run_id === runId` | 见下 |
| ② 查业务表（沿用现有主判据） | `GET {url}/rest/v1/user_data?select=user_id&limit=1`，头 `apikey`、`Authorization: Bearer` | 200 | 见下 |
| ③ 诊断（不影响成败） | `GET {url}/auth/v1/health`，头 `apikey` | 200 | 非 200 时只输出 `::warning::`，不判失败 |

步骤 ① 的失败分类：

| 情形 | 该行必须包含 |
|---|---|
| `fetch` 抛错（DNS / TLS / 超时） | 「已被自动暂停」「Resume」 |
| 401 | 「401」「apikey」 |
| 403（多为缺 RLS 策略，PostgREST code `42501`） | 「403」「schema.sql」 |
| 404（心跳表未建，code `PGRST205`） | 「404」「keepalive_ping」「schema.sql」 |
| 其他非 200/201 | 「HTTP <状态码>」+ 服务端 `message`（若有） |
| 200/201 但读回校验不过（例如缺 select 策略时返回 `[]`） | 「读回」 |

步骤 ② 的失败分类：`fetch` 抛错 → 同「已被自动暂停」提示；401 → 「401」「apikey」；其他 → 「HTTP <状态码>」。

成功时最后追加一行说明：绿色只代表本次活动已记录，不能保证项目不被暂停；收到 Supabase 预警邮件后打开一次 Dashboard。

### 3.3 工作流：改 `.github/workflows/keepalive.yml`

- `cron: '0 */6 * * *'`（UTC 00/06/12/18，即北京时间 08/14/20/02），保留 `workflow_dispatch`、`permissions`、`timeout-minutes: 5`。
- 新增 `actions/checkout@v5` + `actions/setup-node@v5`（`node-version: 22`，脚本零依赖，不跑 `npm ci`），`working-directory: app`，执行 `node scripts/keepalive.mjs`；secrets 仍通过 `SUPABASE_URL` / `SUPABASE_ANON_KEY` 注入。
- 头部注释改写为现行口径：官方规则是什么、2026-12 的只读保活为何没防住、本任务是提高概率不是保证、预警邮件才是真正的预警信号；保留「仓库连续 60 天无提交会被 GitHub 停用定时任务」的提醒。

### 3.4 文档同步

- `README.md`：技术栈表「Supabase 每日保活」→「每 6 小时保活」；「部署」一节的保活段落改写为现行口径，并写明首次需在 SQL Editor 执行心跳表一段。
- `TODO.md`「线上待办」新增 **P0 恢复被暂停的 Supabase 项目**：Resume → 执行心跳表 SQL → 手动运行 Keep-alive 确认绿色（完成前不打勾）。
- `docs/2026-11-03-keepalive-probe-fix.md` 顶部加后记：文中「这次请求本身就是真实 API 活动」的假设已被证伪，指向本方案。

## 4. 边界（明确不做）

- 不升级 Pro；不引入 `service_role`（secrets 不变，心跳表走 anon key + 窄策略）。
- 不改前端应用代码，不改 `user_data` 表与其 RLS，不改 `app/e2e/mock-supabase.mjs`。
- 不新增 localStorage key，不触碰 `fitupLocalKeys()`。
- 不扩大 ESLint / tsconfig 的检查范围（与 `mirror-demos.mjs` 保持一致）。
- 不做告警通道（邮件 / 飞书 / 钉钉），不做自动 Resume。
- 不修 `app/src/test/turnstile.test.tsx` 的偶发未处理异常（2026-11-28 让一次 CI 转红），另立项。
- 不承诺「不会被暂停」。

## 5. 前置条件（用户手动，合并前必须完成）

1. Supabase Dashboard → 选中已暂停项目 → **Resume project**，等域名恢复解析。
2. SQL Editor 执行 §3.1 的 SQL 段（可直接从本文复制）。
3. 告知 PM，由 PM 做 §7 的线上验证。

## 6. 流水线与 commit 划分

1. 研发 agent：从最新 `main` 建分支，提交本方案文档；实现 §3.1–3.3、§3.4。
2. 测试 agent：写 §7.1 单测、同步 README 单测口径，全量跑门禁。
3. 审阅：`code-review` 对 `main..fix/keepalive-heartbeat` 做 Standards + Spec 双轴审。
4. PM：线上验证（§7.3–7.5）→ 硬门禁 → 合并 → 回填本文与 `AGENTS.md` 决策记录。

commit 按性质分开：

- `docs: Keep-alive 加固方案定稿`
- `fix: keepalive 改为每 6 小时真实写入心跳表`（§3.1 + §3.2 + §3.3）
- `docs: 同步保活口径与线上手动步骤`（§3.4）
- `test: keepalive 探针分支单测`
- `docs: README 口径同步 <N> 例 / <M> 文件`

## 7. 验证步骤

### 7.1 单测（新增 `app/src/test/keepalive.test.ts`，注入假 `fetch`，不发真实请求）

1. 全链路成功：步骤 ①②③ 都成功 → `ok: true`；并断言请求形态——POST 地址含 `/rest/v1/keepalive_ping?on_conflict=id`、头含 `apikey` / `Authorization` / `Prefer`（同时含 `resolution=merge-duplicates` 与 `return=representation`）、体是含 `id: 1` 与 `run_id` 的数组。
2. 步骤 ① `fetch` 抛错 → `ok: false`，含「已被自动暂停」「Resume」。
3. 401 → `ok: false`，含「401」「apikey」。
4. 403 → `ok: false`，含「403」「schema.sql」。
5. 404 → `ok: false`，含「404」「keepalive_ping」「schema.sql」。
6. 201 但正文 `[]` → `ok: false`，含「读回」。
7. 201 但 `run_id` 不匹配 → `ok: false`。
8. 步骤 ① 成功、步骤 ② 401 → `ok: false`，含「401」。
9. 步骤 ①② 成功、步骤 ③ 500 → `ok: true`，且含 `::warning::` 行。
10. `url` 或 `key` 为空 → `ok: false`，含「缺少」；带空白的合法值被裁剪后成功（实际请求地址不含空白字符）。
11. CLI 入口：`spawnSync(process.execPath, ['scripts/keepalive.mjs'])` 且环境变量里不带任何 Supabase 变量 → 退出码 1、输出含「缺少」。这一例验证「被直接执行时才运行」的判定在本机和 CI 上都成立。
12. 失败短路：步骤 ① 失败时不再发出步骤 ②③ 的请求。

变异验证：测试 agent 对「读回校验失败」和「403 / 404 分类」各临时改坏一次实现，确认对应用例转红后还原。

### 7.2 全量门禁

`npm run lint`（0 error）、`npm run test`、`npm run build`、`npm run test:e2e`（`@smoke` 连跑 3 次）。本任务不改应用代码与视觉，不涉及 `test:offline` / `test:visual`，也不需要截图留档。

### 7.3 本地试跑（需 §5 完成）

`cd app && node --env-file=.env scripts/keepalive.mjs` → 退出码 0，输出步骤 ①②③ 三个 `✅`。本机有代理抖动，偶发 TLS 失败时重试一次再判断。

### 7.4 分支上手动触发

`gh workflow run keepalive.yml --ref fix/keepalive-heartbeat` 连跑 2 次均绿：第 1 次走 insert，第 2 次走 update，两次都要通过读回校验。

### 7.5 SQL 幂等

用户在 SQL Editor 把 §3.1 的 SQL 段执行两次，均成功。

> **验收裁定（PM，2026-12-11）**：以旁证替代「执行两次」——用户首次执行成功（截图）+ 语句为 `if not exists` / `drop policy if exists` 幂等模式（审阅核对通过）+ 探针实测把 insert / update / select 三条 anon 策略全部走通。不再要求用户重复执行。

## 8. 验收标准

- [x] 单测覆盖 §7.1 的 12 类场景并全绿（425 → **437** / 37 文件）；README 四处口径一致（badge、技术栈表、常用命令、更新日志），目录树测试文件数同步
- [x] 硬门禁全绿：lint 0 error、test、build、e2e `@smoke` ×3（12/12）；PR CI check 首跑遇 `turnstile.test.tsx` 偶发 unhandled exception（437 全过但退出码 1，与本任务无关），重跑全绿 + e2e pass
- [x] §7.3 本地试跑退出码 0（心跳 HTTP 201，insert 路径；REST 200；health 200）；§7.4 分支 dispatch ×2 全绿（心跳 HTTP 200，update 路径 ×2，`run_id` 读回校验均通过）
- [x] §7.5 按 PM 裁定以旁证验收（见 §7.5 引注）
- [x] 合并（`da579b0`）前已由 workflow_dispatch 证实 CI 环境端到端运行并写入；schedule 首次触发（UTC 06:00 / 北京 14:00）后日志出现「心跳已写入」即完全兑现
- [x] README / TODO / `docs/2026-11-03` 后记与现行口径一致，不再出现「连续 7 天无 API 活动即触发」「无需人工干预」
- [x] 边界零越界：secrets 未变、无 `service_role`、应用代码与 `user_data` RLS 未动、mock 未动（审阅双轴确认）

## 10. 审阅结论（双轴，无 P0/P1，PR #70 已合并）

- Standards 轴：三条仓库硬约束全守住（探针只写固定心跳行、接触不到用户数据；零 localStorage；`fitupLocalKeys()` 未动）；SQL 段可重复执行、anon 可写面收窄到单行且无 delete 策略；README 五处口径一致、历史数字未动。**P2**（`text()` 在 try 之外，正文读取超时会逃过失败分类）裁定修复入库（`ce2b12d`）；P3 三项同批入库（`err.cause` 错误根因、URL 去尾斜杠对齐 `mirror-demos.mjs`、TODO 口径 437/37）。
- Spec 轴：§3.1–§3.4 / §6 / §7.1 逐条落地零缺失零越界；两处实现判断均在方案文字范围内——「先裁空白再判空」比旧 workflow 顺序更准，已回填 §3.2（`6bab35a`）；ℹ️ 说明行方案只规定内容未规定前缀，不影响的用例断言。测试断言随后钉紧（三端点地址与头、`calls=3`、key 不泄漏、错误根因，`24cddca`）。
- **裁定不修**：P3 `run_id` 加长度上限——建表 SQL 可能已被用户执行，改约束需重建表，单行表每 6 小时被覆盖、风险趋近零，记录在案。
- 另记：`turnstile.test.tsx` 偶发 unhandled exception（input-otp 定时器在 jsdom 销毁后引用 `window`）已三次随机卡 CI（11-28、12-11 本地外 CI 两场景，437 全过但退出码 1），与本任务无关，已立为后续高优待办（见 TODO）。

## 9. 风险

- **加固后仍可能被暂停**：门槛未公开，官方不保证。若再次发生：Resume 后把预警邮件的处理流程走一遍，并评估升级 Pro。
- **预警邮件可能进垃圾箱**：建议给 Supabase 发件人加白名单，收到后在暂停前打开一次 Dashboard。
- **`turnstile.test.tsx` 偶发转红**：与本任务无关，若本 PR 的 CI 因它失败，重跑即可。
- **恢复前旧任务持续报红**：`main` 上现有的只读保活在 Resume 之前每天会失败一次，属预期，Resume 后自动转绿。
- **GitHub 定时任务有延迟或偶发漏跑**：每 6 小时一次留有余量，漏一次仍有 3 次。
