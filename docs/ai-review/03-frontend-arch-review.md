# FitUp 前端架构师审查报告（03-frontend-arch-review）

> 审查角色：前端架构师  
> 审查时间：2026-12-12  
> 审查基线：`app/src/`、`app/vite.config.ts`、`app/tsconfig.app.json`、`app/dist/assets/`；严格尊重 `TODO.md` 边界（不主张纯形式拆分 `WeeklyPlan.tsx`/`Home.tsx`）。

---

## 一、确定问题（Confirmed Issues）

### FE-C1 · `vite.config.ts` 对象式 `manualChunks` 实际失效，导致 487KB 巨型主包与浏览器长缓存失效【P1】
- **位置**：`app/vite.config.ts:29-36`；`app/dist/assets/`；`app/dist/index.html:8-11`
- **实测证据**：检查构建产物发现：
  - `index-Bi0ULiBg.js` 高达 **498,729 B（~487 KB）**；
  - `supabase-De9GV7Vy.js` 仅 **772 B**（空壳，仅含 helper），`@supabase/auth-js`、`@supabase/postgrest-js` 等子包全部漏回主包；
  - `react-DK1DYiqS.js` 仅 **48,638 B**，因为 `main.tsx:2` 导入的是子路径 `'react-dom/client'`，对象式 `manualChunks` 未能捕获 `react-dom-client`，导致 ReactDOM 渲染器也留在了主包内，且 `dist/index.html` 为 772B 的空 chunk 发了无意义的 `<link rel="modulepreload">`；
  - 同时 `App.tsx:5-6` 静态引入 `Home` 与 `Auth`，导致未登录用户首屏必须下载全量已登录业务代码与 `Onboarding`。
- **改进方案**：
  1. 改用函数式 `manualChunks(id)` 精确匹配 `/node_modules/(react|react-dom|scheduler|react-router)/` 与 `/node_modules/@supabase/`（保持避开 `recharts`，不破坏按需加载图表库的设计）；
  2. `App.tsx` 对 `Home` / `Auth` 改用 `React.lazy`，`Home.tsx` / `Overview.tsx` 对 `Onboarding` / `TransformationDialog` 改用 `React.lazy`，`celebrate.ts` 内部动态 `import('canvas-confetti')`。
- **风险与工作量**：极低风险 · 小–中工作量（0.5–1 人天）。

### FE-C2 · `Home.tsx` 自动跨周效应在 `loadError` 下触发“幽灵推进”，破坏离线同步不变量【P0】
- **位置**：`app/src/pages/Home.tsx:100-118`；`app/src/lib/store.ts:680-689, 733-737, 767-781`
- **代码证据**：`Home.tsx:102` 的 `useEffect` 仅守卫 `if (!ready || rolledOver.current || needsOnboardingVal) return`，未判定 `loadError`。当 `loadUserData` 失败（`store.ts:682`）使 `loadError` 非空但 `ready=true` 时，若本地缓存的 `weekPlan.startDate` 落后于当前周一，`Home` 会立刻自动生成新周并调用 `setWeekPlan(next)`，触发 `store.ts:734` 标脏，导致之后「重试」把陈旧缓存整份覆盖上云端。此外依赖仅 `[ready]`，长期打开的标签页跨越周一零点也不会自动评估。
- **改进方案**：在 `Home.tsx:102` 加入 `|| loadError` 守卫并纳入依赖数组；可选配合 `visibilitychange` 事件检查跨周。
- **风险与工作量**：极低风险 · 极小工作量（<0.5 人天）。

### FE-C3 · 业务领域规则存在多处重复实现且已产生事实上的数据漂移（SSOT 缺失）【P1】
- **位置与证据**：
  1. **本周完成度 / 训练天数**：`store.ts:338-363`（`calcWeekProgress` 排除 `rest` 日） vs `weekCompare.ts:45-55`（遍历包含 `rest` 日）；
  2. **坚持周数**：`TodayHero.tsx:18-19`（`weekPlan.week`） vs `transformation.ts:86`（`feedbacks.length`）；
  3. **目标导向体重方向**：`store.ts:493-509`（`weightDeltaTone`） vs `TransformationDialog.tsx:30-35`（`weightGood`） vs `transformation.ts:112-116`（`weightDeltaAligned`，三处对 `recomp`/`maintain` 返回值各异）；
  4. **基准计划推算 & 日期工具**：`(new Date().getDay() + 6) % 7` 分散在 3 处；`copyWeekPlanFromProfile`（`planEngine.ts:818`）用 `addDays(new Date(), 7)` 而 `buildNextWeekPlan`（`planEngine.ts:804-808`）按 `fromPlan.startDate` 顺延，连续提前生成两周时前者会让两周 `startDate` 重叠；`DEMO_GAP_ALLOW_MISSING` 在 `demoGaps.ts` 与测试中双份维护。
- **改进方案**：收敛单一数据源——`weekCompare` 复用 `calcWeekProgress`；`transformation` 统一 `weeksPersisted` 口径；全站颜色与方向语义以 `weightDeltaTone` 为唯一源；`copyWeekPlanFromProfile` 对齐 `buildNextWeekPlan` 的 `startDate` 递推。
- **风险与工作量**：低风险 · 中工作量（0.5–1 人天）。

### FE-C4 · `readCache` / `readLegacyData` 绕过结构校验，且 `sanitizeRemoteUserData` 校验过浅 + 6 处 `Date` 缺 `NaN` 保护存在崩溃链【P0】
- **位置**：
  - `app/src/lib/store.ts:598-609`（`readCache`）；`app/src/lib/sync.ts:46-73, 142-159`（`sanitizeRemoteUserData`、`readLegacyData`）
  - 越界读取点：`Home.tsx:247`、`Overview.tsx:98`、`TodayHero.tsx:59`（假设 `weekPlan.days[todayIdx]` 必存在）
  - 裸 `format(new Date(str + 'T00:00:00'), ...)` 无 `isNaN` 校验：`Overview.tsx:368`、`BodyData.tsx:354`、`Feedback.tsx:296`、`weightChart.ts:36`、`weekCompare.ts:38-39`、`exportCsv.ts:58`
- **代码证据**：`readCache` 直接 `JSON.parse` 后 `{ ...defaultCloudState(), ...data }`，随后 `cleanExerciseLogMap(merged.setLogs)`；若缓存中 `setLogs` 为 `null` 或某项非数组，`readCache` 抛异常直接丢弃整份缓存（含 `dirty` 未上云数据）！若 `weekPlan.days` 损坏不足 7 天，`Home.tsx:247` 取 `todayPlan.type` 立即抛出 `TypeError`；若 `startDate`/`date` 非法，6 处 `format()` 会抛出 `RangeError: Invalid time value` 击穿至 `ErrorBoundary`。另外 `Home`/`Overview`/`Nutrition`/`transformation`/`weekCompare` 均隐式假定 `weights` 已按时间升序。
- **改进方案**：抽出通用 `sanitizeCloudData`（验证 `days.length >= 7` 且每日对象结构完整、`setLogs` 值与 `sets` 均为数组、`weights` 归一化排序）并让 `readCache`、`readLegacyData`、`loadUserData` 统一过一遍；抽统一安全 `parseLocalDate` / `formatLocalDate` 工具替代裸 `new Date(... + 'T00:00:00')`；对 `todayPlan` 做安全 `rest` 兜底。
- **风险与工作量**：低风险 · 中工作量（0.5–1 人天）。

### FE-C5 · `Onboarding.tsx`「先看计划」允许写入 `NaN` 持久化；`Overview` 身高框不可清空且无上下界【P1】
- **位置**：`app/src/pages/Onboarding.tsx:41, 119-125, 154-157, 245-266, 466`；`app/src/sections/Overview.tsx:189-196`
- **代码证据**：清空 `Onboarding` 数字框时 `Number(e.target.value)` 或非法输入可能产生 `NaN`；而 `previewQuick()`（L154）跳过 `isBasicsValid` 直接调用 `makeProfile()`，`clamp(NaN, 100, 250)` 依然返回 **`NaN`**！点击「开始第 1 周」后 `heightCm: NaN` 经 `JSON.stringify` 变成 `null` 持久化，导致页头显示 `null cm`、BMI 计算为 `NaN`/`Infinity`。`Overview.tsx:194` `Number(e.target.value) || p.heightCm` 则阻止退格清空，且输入 `5` 也会直接同步上云。
- **改进方案**：`clamp` 对 `!Number.isFinite(v)` 回退安全默认；`previewQuick` 前置 `isBasicsValid` 校验；数值输入框使用字符串草稿态并在合法校验通过后再提交 `number`。
- **风险与工作量**：极低风险 · 小工作量（0.5 人天）。

### FE-C6 · `TurnstileWidget` 脚本重试永久挂起、`ErrorBoundary` 重载标志永不清除、`useCountUp` StrictMode 冻结【P0/P1】
- **位置**：`app/src/components/TurnstileWidget.tsx:31-58`；`app/src/components/ErrorBoundary.tsx:13, 34-37, 52`；`app/src/hooks/useCountUp.ts:15-26`
- **代码证据**：
  1. `TurnstileWidget.tsx:55-58` 脚本 `onerror` 时只清 `scriptPromise = null` 而不 `script.remove()`，下次重挂载命中 L32 `existing` 并监听一个已失效 `<script>` 节点，Promise 永久悬停，导致既不渲染也不回调 `onLoadError`。
  2. `ErrorBoundary.tsx:34-36` 写入 `sessionStorage['fitup:chunk-reload'] = '1'` 后永不过期/永不清除，长期打开的标签页在第 2 次发版遇到 chunk 404 时无法自动刷新恢复。
  3. `useCountUp.ts:18-21` 在 `prefers-reduced-motion: reduce` 路径下于 `useEffect` 同步修改 `displayRef.current = target` 然后才约 `rAF`；StrictMode 双跑 cleanup 取消首次 `rAF` 后，第二次 effect 在 L16 因 `from === target` 直接 `return`，导致数值永久冻结！且 L26 当 `duration <= 0` 时会出现 `0/0 = NaN`。
- **改进方案**：`TurnstileWidget` 出错时移除失败 `<script>`；`ErrorBoundary` 改存时间戳（如 15s TTL）并在手动点刷新时清除；`useCountUp` 把 `displayRef.current = target` 移入 `rAF` 回调内并处理 `duration <= 0`。
- **风险与工作量**：极低风险 · 小工作量（0.5 人天）。

### FE-C7 · `WeeklyPlan.tsx` 动作替换读错周次、共用确认态串扰及弹窗缺 `key` 隔离【P1】
- **位置**：`app/src/sections/WeeklyPlan.tsx:551, 555, 659-681, 704, 767, 780, 976, 1020`
- **代码证据**：
  1. L1020 动作替换传给 `listAlternatives` 的是 `findWeekFeedback(feedbacks, weekPlan.week, ...)`（本周反馈），而非影响本周计划的 `weekPlan.week - 1` 反馈。
  2. L551 `confirming` 状态同时被周日卡「生成下周计划」、蓝色卡「完成本周」与「提前进入下周」共用，一处点击会让另一处也进入确认态且永不自动取消。
  3. L976 `<ExerciseLogDialog>` 缺少 `key`，打开期间若计划变化会残留旧动作状态；L555 `expandedDays` 仅挂载初始化，跨周或顺延后不联动更新。
- **改进方案**：L1020 改为读取 `weekPlan.week - 1` 反馈；拆开各自局部确认状态（或带定时器自动复位）；给 `ExerciseLogDialog` 增加包含 `${weekPlan.week}:${di}:${ei}:${ex.name}` 的 `key`；顺延成功后自动把 `targetIdx` 纳入 `expandedDays`。
- **风险与工作量**：极低风险 · 小工作量（0.5 人天）。

### FE-C8 · `Feedback.tsx` 双向 `useEffect` 引发击键放大重渲染、跨周草稿串扰及缺少剪贴板降级【P2】
- **位置**：`app/src/sections/Feedback.tsx:45-62, 84, 121-124`；`app/src/sections/WeeklyPlan.tsx:659-681`
- **代码证据**：`Feedback.tsx:60-62` 在每次状态变化后通过 `useEffect` 调 `Home` 的 `setDraft(...)`，导致输入 1 个字符触发整棵 `Home` 树连带重渲染；同时 `WeeklyPlan.tsx` 切换下一周或沿用本周时未清空 `feedbackDraft`，会把上一周未提交草稿带入下一周；L121 `navigator.clipboard.writeText` 未捕获异常，非 HTTPS 或拒权场景会报错。
- **改进方案**：草稿绑定 `(week, cycleId)`（不匹配即忽略）或改用 ref 同步以免触发 `Home` 全树重渲染；`nextWeek` / `copyLast` 时通知清空草稿；`copyLatest` 复用 `FeedbackDialog` 的异常降级逻辑并清理定时器。
- **风险与工作量**：低风险 · 小工作量（0.5 人天）。

### FE-C9 · `useCloudStorage` 每次渲染重建 7 个 Setter 引用，且 `stateRef` / StrictMode updater 存在架构隐患【P2】
- **位置**：`app/src/lib/store.ts:658-660, 697-714, 721-740, 804-830`；`app/src/hooks/useAuth.ts:21-43`；`app/src/sections/BodyData.tsx:63-75, 93-95`
- **代码证据**：
  1. `store.ts:815-821` 每次渲染重新调用 `makeSetter('profile')` 等 7 次，生成 7 个全新函数引用，彻底破坏子组件 `React.memo`；
  2. `store.ts:697-701` 在 `setState(prev => ...)` 纯函数内部修改 `syncedStateRef.current`；L658 `stateRef.current = state` 放在异步 `useEffect` 更新；
  3. `store.ts:726` 当 `loadError`/`ready` 变化但 `state` 没变时仍重复执行整份 `JSON.stringify(state)`；
  4. `BodyData.tsx:63-95` 日历每个渲染周期对 ~42 个格子重复执行 `weights.some()` 与 `feedbacks.some()`，应以 `useMemo` 转为 `Set<string>` 查询。
  5. `useAuth.ts:25-35` 缺少 `active` 卸载/并发标记。
- **改进方案**：用 `useMemo` 稳定返回 7 个 setter；记录 `cachedStateRef` 避免无变更重复序列化写入 `localStorage`；移出 updater 内对 ref 的副作用并加 `cancelled` 守卫；日历用 `Set` 将查询降为 $O(1)$；把 `useCountUp` 抽成叶子组件 `<AnimatedNumber>` 控制 60fps 刷新半径。
- **风险与工作量**：中低风险 · 中工作量（0.5–1 人天）。

---

## 二、潜在风险（Potential Risks）

1. **FE-R1 · `planEngine` 与 `demos`、`store`、`Feedback` 间的隐式字符串耦合**：`demos.ts:945-950` 按遍历顺序 `startsWith` 匹配，新增更短前缀 key 时极易错配（且库内已有 `'肩上推举'` 与 `'杠铃/哑铃肩上推举'` 等重复 key）；伤病替代动作 `'轻量侧平举（小幅度）'`（`planEngine.ts:377`）在 `store.ts:142` `WEIGHTED_KEYWORDS` 中缺失 `侧平举`；`applyFeedbackToDays`（`planEngine.ts:693`）与 `store.ts:134` 用了两套不同的 `sets` 解析正则；`demos.ts:40-50` 模块顶层求值读取 `VITE_SUPABASE_URL` 不利于测试切换。（低–中工作量）
2. **FE-R2 · `Auth.tsx` 倒计时每秒重建定时器 & 登录请求缺 `try/finally`**：`Auth.tsx:141-154` 将 `cooldown` 放入 `useEffect` 依赖每秒重建 `setInterval` 且固定 `c - 1` 会在后台漂移；`handleSendOtp`/`handleResend`/`handleVerify`（L196-246）若异步函数意外 reject 未用 `try/finally`，会导致 `submitting` 与 `verifyingRef.current` 永久锁死。（极低工作量）
3. **FE-R3 · `ExerciseDemoButton` 边界空组崩溃与定时器依赖**：`ExerciseDemoButton.tsx:98, 123` 若传入空 `sources` 数组，`source.type` 抛 `TypeError`；`sources` 变化时 `idx`/`failed` 不自动复位；`celebrate.ts:36-62` `celebrateWeekDone` 在 120Hz 屏幕每帧无节流发射大量粒子。（极低工作量）
4. **FE-R4 · `tsconfig.app.json` 未开启 `noUncheckedIndexedAccess` 且 Supabase 无泛型强转**：`supabase.ts:10-11` 未传数据库 `Database` 类型定义，使 `sync.ts`/`account.ts` 靠 `as unknown as` 绕过字段校验；数组索引未检查隐藏空值隐患。（中工作量）

---

## 三、优化建议（Optimization Suggestions）

1. **FE-O1 · 拆分 `demos.ts` 索引与详表按需动态加载 + 压缩二维码图**：将 `demos.ts`（1005 行）拆成极轻量的动作存在性索引（`hasDemo(name)`）和按需动态 `import` 的步骤/URL 详表，减轻 `WeeklyPlan` 初始 chunk 体积；把 `app/public/wechat-group-qr.png`（~598 KB）无损/有损压缩至 <80 KB 并加 `loading="lazy"`。（低工作量）
2. **FE-O2 · 抽离共享日期与统计辅助模块**：在不破坏 `TODO.md`「不纯形式拆巨型组件」原则的前提下，将分散的 `parseLocalDate`/`formatLocalDate`/`todayDayIndex`/`TONE_TEXT_CLASS` 收敛到轻工具模块，让所有页面享有编译期与运行时一致的日期与空值安全。（低工作量）
