# FitUp 后端与数据工程师审查报告（04-backend-data-review）

> 审查角色：后端和数据工程师  
> 审查时间：2026-12-12  
> 审查范围：`supabase/`、`sync.ts`、`store.ts`、`account.ts`、`exportCsv.ts`、`supabase.ts`、`useAuth.ts`、`Auth.tsx`、`TurnstileWidget.tsx`、`mirror-demos.mjs`、`.github/workflows/`；严格遵守 `AGENTS.md` 硬约束与 `TODO.md` 中 T7b（不拆表、不做字段级合并）边界。

---

## 一、确定问题（Confirmed Issues）

### BE-C1 · `dirty=true` 但本地缓存缺失/损坏时，`mergeRemoteState` 会用默认空状态覆盖云端全部真实数据【P0】
- **位置**：`app/src/lib/store.ts:620-634`（`mergeRemoteState`）、`:650`（`useState` 初值）、`:675-701`、`:725-734`
- **代码证据**：`store.ts:725-734` 把写入 `cloudCacheKey` 与置位 `cloudDirtyKey` 放在两个分离的 `try/catch` 中（写缓存遇 `QuotaExceededError` 被吞掉时，1 字节 `dirty='1'` 仍会落盘）；或者缓存 JSON 损坏导致 `readCache(userId)` 返回 `null`。下次启动时：
  - L650 `state` 初始化为 `defaultCloudState()`（7 个字段全非 `undefined`）；
  - L675 `if (isCloudDirty(userId) && readCache(userId))` 为假，于是继续拉取云端 `remote`；
  - L696-700 此时 `dirty` 为 `true`，调用 `mergeRemoteState(prev, remote, true)`。但 L627-632 仅当 `out[key] === undefined` 时才补入 `remote`，由于 `defaultCloudState()` 没有 `undefined` 域，**远端真实数据被 100% 丢弃**，随后 800ms 防抖将空文档整份 upsert 覆写云端！
- **数据/安全影响**：一旦本地缓存写入失败或局部损坏且带 `dirty` 标记，会静默清空用户在 Supabase 中的全部历史记录。
- **改进方案**：`store.ts:675` 若 `isCloudDirty(userId)` 为真但 `readCache(userId)` 为 `null`（没有实际待同步的本地副本），先执行 `clearCloudDirty(userId)` 再按正常路径拉取远端（`protectLocal = false`）；同时把 `syncedStateRef.current` 赋值移出 `setState` 函数式 updater。
- **风险与工作量**：极低风险 · 极小工作量（改 ~10 行 + 补 2 条单测）。

### BE-C2 · `Home.tsx` 自动跨周效应在 `loadError` 期间标脏，突破 T7a「无操作不回写云端」防线【P0】
- **位置**：`app/src/pages/Home.tsx:101-118`；`app/src/lib/store.ts:733-737, 767`
- **代码证据**：`Home.tsx:102` 未判断 `loadError`，在弱网读失败、使用陈旧本地缓存渲染时若跨周，仍自动调用 `setWeekPlan(next)`，触发 `store.ts:734` 置 `dirty='1'`，使后续点「重试」反向用旧缓存数据覆盖云端最新记录。
- **改进方案**：`Home.tsx:102` 加上 `|| loadError` 守卫并将 `loadError` 纳入依赖。
- **风险与工作量**：极低风险 · 极小工作量（改 2 行 + 1 条单测）。

### BE-C3 · 站长手动清理 `auth.users` 的文档 SQL 缺少时间宽限，可能误删活跃/刚注册用户【P0】
- **位置**：`docs/2026-10-18-account-data-rights.md:35-36`
- **代码证据**：
  ```sql
  delete from auth.users u
  where not exists (select 1 from public.user_data d where d.user_id = u.id);
  ```
  任何刚通过 OTP 验证正在引导页填写画像、或首次登录后因弱网 `saveUserData` 失败而离线使用的新用户，其 `auth.users` 已建号但 `public.user_data` 尚无记录。执行该 SQL 会直接删除正常在用用户的认证账号。
- **改进方案**：为清理 SQL 增加 `and coalesce(u.last_sign_in_at, u.created_at) < now() - interval '7 days'`（或 `30 days`）时间宽限，并提醒先 `select` 预览；长期可选引入持 `service_role` 的 Edge Function 真删 `auth.users`。
- **风险与工作量**：零风险 · 极小工作量（5 分钟）。

### BE-C4 · `retry()` 在保存期间有新编辑时导致 `loadError` 同步死锁【P1】
- **位置**：`app/src/lib/store.ts:737, 767-782`
- **代码证据**：`loadError` 期间点「重试」发送 `snapshotA`。在途期间若用户又勾了一个动作变为 `snapshotB`，持久化 effect 因 L737 `if (loadError) return` 不会调度防抖。`snapshotA` 成功后，L771 `if (ok && stateRef.current === snapshot)` 为假，导致 `else if (!ok)` 也不进，**`setLoadError(null)` 永不执行**，横幅不消失且 `snapshotB` 永远无法自动推上云端。
- **改进方案**：只要 `ok === true`，立即更新 `syncedStateRef.current = snapshot`、`setLoadError(null)`、`setSyncError(false)`；仅把 `clearCloudDirty(userId)` 留在 `stateRef.current === snapshot` 条件内，让 effect 为 `snapshotB` 安排 800ms 防抖推送。
- **风险与工作量**：极低风险 · 极小工作量（改 6 行 + 1 条竞态单测）。

### BE-C5 · `withTimeout` 不中止底层请求导致乱序写入覆盖【P1】
- **位置**：`app/src/lib/sync.ts:27-41, 86-127`；`app/src/lib/account.ts:90-106`
- **代码证据**：`sync.ts:24-25` 仅用 `setTimeout` reject 外层 Promise 而未向 PostgREST 请求传入 `AbortSignal`。弱网下 `saveUserData(S1)` 8s 超时后，用户在第 9 秒重推新状态 `S2` 成功，第 10 秒迟到的 `S1` 到达 Supabase 会把云端 `S2` 覆盖回旧的 `S1`。
- **改进方案**：利用 `@supabase/supabase-js` PostgREST 原生 `.abortSignal(controller.signal)` 在超时回调里真正 `controller.abort()`；同时在 `useCloudStorage` 中序列化在途写入（避免 `retry` 与防抖并发写入）。
- **风险与工作量**：低风险 · 小工作量（0.5 人天，需微调 `syncTimeout.test.ts` 的 chain mock）。

### BE-C6 · 同浏览器多标签页缺乏 `storage` 同步，导致状态覆盖与删号后数据复活【P1】
- **位置**：`app/src/lib/store.ts:23-61, 649-759`；`app/src/lib/account.ts:124-137`
- **代码证据**：`cloudDirtyListeners` 仅限单标签内存；全仓无 `window.addEventListener('storage', ...)`。桌面端同时开两个标签页时，旧状态标签页只要有一次点击就会用旧内存覆写另一标签刚上云的新记录；更严重的是，Tab A 执行删号清空云端和缓存后，若 Tab B 刚巧在 800ms 防抖窗口内或尚未感知登出，仍可带着未过期的 1h JWT 将本地状态重新 `upsert` 复活 `user_data`。
- **改进方案**（不新增 `localStorage` key）：在 `useCloudStorage` 监听 `storage` 事件，检测到 `cloudCacheKey`/`cloudDirtyKey` 被清空（另一标签删号）立即取消本地防抖定时器；检测到其他标签写入更新缓存且本标签无未提交改动时同步 `state` 与 `syncedStateRef`。
- **风险与工作量**：中低风险 · 中工作量（0.5 人天 + 多标签同步单测）。

### BE-C7 · 旧版 `fitup:*` 永不清理引发跨账号隐私串号与删号重登复活，且缺少 `sanitize` 清洗【P1】
- **位置**：`app/src/lib/sync.ts:138-159`（`readLegacyData`）；`app/src/lib/store.ts:702-709`；`app/src/lib/account.ts:80-87`
- **代码证据**：`readLegacyData` 保留了 6 个 `fitup:*` 旧 key 且不经过 `sanitizeRemoteUserData`。同一浏览器上账号 A 迁移退出后，新账号 B（远端为空）登录时会自动把 `LS_KEYS` 再次迁入账号 B 的云端，造成跨账号健康数据泄露；若老旧 `weekPlan` 缺损则会直接导致渲染崩溃。
- **改进方案**（不新增 key，不破坏 `fitupLocalKeys()`）：`readLegacyData()` 返回前经过统一的清洗函数；当迁移且 `saveUserData` 确认成功（`ok === true`）并写入 `fitup:u:${userId}` 缓存后，清除 6 个旧版 `LS_KEYS`。
- **风险与工作量**：低风险 · 小工作量（0.5 人天，需对齐 `sync.test.ts:34` 测试用例）。

### BE-C8 · CSV 导出存在公式注入风险（CWE-1236），且 `checksCsv` 缺日期校验、`weightsCsv` 未排序【P1】
- **位置**：`app/src/lib/exportCsv.ts:9-14, 23-34, 58, 75-83`；`app/src/lib/account.ts:53-61`
- **代码证据**：`csvCell` 仅转义 `, " \r \n`，未防护以 `= + - @ \t \r` 开头的字符串公式；`checksCsv:58` 未校验 `weekPlan.startDate` 合法性直接喂给 `addDays`/`format`；`weightsCsv` 未排序；`downloadCsv`/`downloadExport` 在 `a.click()` 后同步 `URL.revokeObjectURL(url)` 在部分移动端浏览器可能提前失效。
- **改进方案**：`csvCell` 对 `typeof v === 'string' && /^[=+\-@\t\r]/.test(s)` 前置单引号 `'`（保留纯负数 `number`）；`checksCsv` 检验 `Date` 合法性；`weightsCsv` 使用 `compareWeightEntries` 排序；`revokeObjectURL` 延迟 1000ms 释放。
- **风险与工作量**：极低风险 · 极小工作量（<0.5 人天）。

### BE-C9 · `Turnstile` 服务端与客户端开启状态漂移风险及脚本失败挂起；Supabase Auth 错误英文直出【P1/P2】
- **位置**：`app/src/pages/Auth.tsx:19-20, 188-194`；`app/src/components/TurnstileWidget.tsx:32-43`；`app/src/hooks/useAuth.ts:55, 68`；`TODO.md:10-13`
- **代码证据**：
  1. `TODO.md` 显示服务端 Turnstile 尚未开启（任何人可直接调用公开项目 URL/anon key 对 `/auth/v1/otp` 刷邮箱建号）；且若运维在未确认前端带 `VITE_TURNSTILE_SITE_KEY` 部署生效前先开服务端开关，全站将立刻无法登录。
  2. `TurnstileWidget.tsx:33-43` 对已存在的失败 `<script>` 节点只绑定未来事件导致重试挂死。
  3. `useAuth.ts:55, 68` 把 GoTrue 原始英文 `error.message` 直接返回展示，泄露后台邮件/风控细节并与前端文案割裂。
- **改进方案**：严格执行「先部署前端 `VITE_TURNSTILE_SITE_KEY` 验证生效 + 配好 Supabase Rate Limits → 再开服务端 Turnstile」顺序；为 `TurnstileWidget` 增加 10s 超时与失败 `<script>` 清理；在 `useAuth.ts` 对常见 Auth 错误码做中文友好映射。
- **风险与工作量**：低风险 · 小工作量（0.5 人天）。

---

## 二、潜在风险（Potential Risks）

### BE-R1 · `public.user_data` 缺少 JSONB 形状/体积约束与服务端 `updated_at` 触发器，RLS 缺幂等重建与角色限定
- **位置**：`app/supabase/schema.sql:4-15`；`app/supabase/storage-exercise-demos.sql:1-12`；`app/src/lib/sync.ts:113`
- **分析**：
  - 用户持有效 JWT 可直连 PostgREST，若无 `check (jsonb_typeof(data) = 'object')` 与 `pg_column_size(data) <= 524288`，恶意调用可塞入非对象（导致前端误判新用户覆写）或数 MB 垃圾数据；`updated_at` 依赖客户端时钟。
  - RLS `"users manage own row"` 可优化为 `for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)` 并加上 `drop policy if exists` 保证 SQL 脚本幂等。
  - `storage-exercise-demos.sql` 可加上 `file_size_limit: 5242880`、`allowed_mime_types: ['video/mp4']` 与幂等重建策略。

### BE-R2 · `checks` 历史周无界累积与 `false` 键残留、`Feedback` 备注无长度上限
- **位置**：`app/src/sections/WeeklyPlan.tsx:645, 665, 677`；`app/src/sections/Feedback.tsx:205-210`；`app/src/lib/store.ts:197-198`
- **分析**：取消打卡写入 `false` 而不是 `delete`；推进到新周从不清理历史周的 `checks` 键（UI 全部只读当前周）；`Feedback` 的 `<Textarea>` 没有 `maxLength={500}`（对比 `FeedbackDialog` 有 500 限制）。另外 `store.ts:197-198` 与 `Home.tsx:360` 仍保留过期的「只保留当前周」注释，与实际 `EXERCISE_LOG_CAP=30` 跨周保留实现不符。

### BE-R3 · 离线超过 JWT 1 小时有效期后 `getSession()` 刷新失败踢出登录态
- **位置**：`app/src/hooks/useAuth.ts:25-35`；`app/src/App.tsx:21-25`
- **分析**：默认 JWT 有效期 3600s。彻底断网超过 1 小时重新打开页面时，`supabase.auth.getSession()` 尝试刷新 token 失败返回 `session: null`，用户会被退回登录页无法查看已缓存计划（本地数据仍在但不可达）。建议在文档/提示中明确离线边界，或结合业务评估合理 JWT 有效期。

### BE-R4 · `mirror-demos.mjs` 解析脆弱、缺超时与 `Cache-Control`、未拦截 `sb_publishable_` key
- **位置**：`app/scripts/mirror-demos.mjs:26, 39-41, 74, 111-120`
- **分析**：用正则扫描全文件（含注释）提取 `mw(...)` 而非复用 `collectDemoVideoKeys()`；下载/上传 `fetch` 无超时；未设 `Cache-Control: public, max-age=2592000` 导致 Storage 默认 1 小时过期，浪费出口流量；未直接拦截 `sb_publishable_` 前缀误传；非原子写入 `rawPath`/`outPath` 在中断后可能遗留坏 mp4。

### BE-R5 · `keepalive.yml` 60 天无提交停用风险及无重试机制
- **位置**：`.github/workflows/keepalive.yml:6, 45-48`
- **分析**：主线清空进入维护期后，若 60 天无 commit，GitHub Actions 会自动停用定时保活，第 67 天 Supabase 免费版将自动暂停；且 `curl` 无 `--retry`，瞬时网络抖动即误报；对于新版 `sb_publishable_` key，向 `Authorization: Bearer` 传递非 JWT 存在兼容隐患（仅传 `apikey` 头或按 `eyJ` 前缀区分）。

---

## 三、优化建议（Optimization Suggestions）

> 严格遵守不拆表/不改字段合并（T7b）、不新增随意 `localStorage` key、不违背 `fitupLocalKeys()` 原则。

1. **BE-O1 · 数据安全热修复合集（P0/P1）**：一次性补齐 `dirty & !cache` 清脏、`Home` `!loadError` 跨周守卫、`retry()` 无条件清 `loadError`、`readLegacyData` 清洗与迁移后清理、`csvCell` 防公式注入。（工作量：1 人天，纯前端/工具层改动）
2. **BE-O2 · 数据库与存储桶幂等加固 SQL（P2）**：补充 `schema.sql` 对象类型/512KB 体积/服务端 `updated_at` 触发器/initPlan 优化及 `storage-exercise-demos.sql` MIME 与 5MB 限制，并更新 `docs/2026-10-18-account-data-rights.md` 清理 SQL 的 7 天宽限期。（工作量：0.25 人天）
3. **BE-O3 · 离线并发与脚本/保活鲁棒性提升（P1/P2）**：引入 `AbortSignal` 取消超时请求与写入序列化、`storage` 事件跨标签防覆盖防复活；加固 `mirror-demos.mjs`（超时、原子写、`Cache-Control`）并增设外部免费定时探针兜底 60 天停用。（工作量：1 人天）
