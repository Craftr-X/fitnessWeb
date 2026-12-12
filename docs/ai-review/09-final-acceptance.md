# FitUp 第六阶段：最终验收报告（09-final-acceptance）

> 验收日期：2026-12-12  
> 验收分支：`feature/ai-product-review`（批次 1～5 共覆盖 `P0-1`～`P0-6`、`P1-1`～`P1-9`、`P2-1`～`P2-7` 全部 22 项优化任务）  
> 测试引擎：Vitest `4.1.10` + Testing Library；Playwright（Chromium，`1440×900` / `768×1024` / `390×844` × 浅色 / 深色）  
> 运行环境：`vite` dev server (`http://127.0.0.1:3100`) + 本地替身 [mock-supabase.mjs](file:///Users/1024/ai-coding-projects/fitnessWeb/app/e2e/mock-supabase.mjs) (`http://127.0.0.1:54321`)  
> 约束遵守：严格核对 [AGENTS.md](file:///Users/1024/ai-coding-projects/fitnessWeb/AGENTS.md) 三条硬约束与全部发布门禁。

---

## 一、最终验收结论

- **验收结论**：**通过本地与 Mock 全门禁验收**（可交付合并评审；涉及真实线上 Supabase 凭据的真后端项目按既定范围标记为待线上联调补测）。
- **核心成果对比**：
  - 修复全部 6 项 P0 数据安全/同步覆盖/公式注入/防崩溃隐患、9 项 P1 口径冲突/交互断点/Tailwind 失效类/移动端溢出/分包与 CI 缺口、7 项 P2 表单体验/无障碍/草稿隔离/渲染性能/SQL 与脚本加固。
  - 单测基线从审查前 `407` 例（34 文件）扩充至 **`464` 例（44 文件）**，E2E 冒烟从 `4` 条扩充至 **`6` 条**（且连跑 3 轮全绿），弱网/离线从 `3` 条扩充至 **`4` 条**，并补充 TypeScript 测试检查（`npm run test:types`）。
  - 生产首屏主包 `index` 从 `521.10 kB` 降至 **`77.66 kB`（gzip `25.20 kB`）**，且 `dist/index.html` 无 `recharts` 预加载。

---

## 二、完整自动化测试与构建门禁

> 以下结果均在批次 5 全部业务与测试改动完成后实测获得：

| 检查项 | 执行命令 | 结果 | 关键指标 |
|---|---|---|---|
| ESLint 静态检查 | `cd app && npm run lint` | ✅ 通过 | 0 error，0 warning |
| 测试 TypeScript 检查 | `cd app && npm run test:types` | ✅ 通过 | `tsc -p tsconfig.test.json --noEmit` 0 error |
| 镜像脚本语法检查 | `node --check app/scripts/mirror-demos.mjs` | ✅ 通过 | 语法无误 |
| 单元测试套件 | `cd app && npm run test` | ✅ 通过 | **44 个测试文件 / 464 个用例全绿** |
| 类型与生产构建 | `cd app && VITE_SUPABASE_URL=https://placeholder.supabase.co VITE_SUPABASE_ANON_KEY=placeholder npm run build` | ✅ 通过 | `3.83s`；`index` `77.66 kB`（gzip `25.20 kB`）、`react` `230.23 kB`、`supabase` `211.93 kB`、`BodyData`（含 `recharts` 懒加载）`463.26 kB` |
| E2E 冒烟（连跑 3 轮） | `cd app && npm run test:e2e` × 3 | ✅ 3/3 通过 | 3 轮均为 **6 / 6 通过**（25.5s / 25.0s / 24.6s） |
| E2E 弱网/离线回归 | `cd app && npm run test:offline` | ✅ 通过 | **4 / 4 通过**（38.6s，覆盖 503 重试、断网重推、删号防复活、超时不卡 splash） |
| E2E 视觉基线 | `cd app && npm run test:visual` | ✅ 通过 | **4 / 4 通过**（56.2s，刷新 `docs/e2e-screenshots/` 390/1440 深浅色截图） |

---

## 三、核心用户流程实机核查

| 流程模块 | 审查前实测问题（Phase 3） | 优化后实机实测结果（Phase 6） | 结论 |
|---|---|---|---|
| **登录与注册**（`Auth`） | 非法邮箱无红框（`rgb(39, 190, 170)`）；OTP 2–6 格无左边框（`0px`）；换邮箱被旧 60s 冷却拦截 | 非法邮箱边框计算色变为红色 **`rgb(186, 44, 44)`**；6 格 OTP `borderLeftWidth` 为 **`["1px","1px","1px","1px","1px","1px"]`**；换填新邮箱可立即发送验证码；补全 `role="alert"`/`status` 与错误中文化 | ✅ 通过 |
| **新用户引导**（`Onboarding`） | 清空年龄点「先看计划」跳过校验写入 `NaN`；快速预览主按钮误导直接开始第 1 周 | 清空年龄点「先看计划」立即拦截并提示「请检查基础信息填写是否合理」（见 `onboarding.test.tsx` 与实机截屏验证）；快速预览主按钮改为「继续完善偏好」并明示默认假设 | ✅ 通过 |
| **首页与「今日」Tab** | `<TabsList>` 切 Tab 跳动（`top: 430px → -8px`）；`TodayHero` 与 `本周 vs 上周` 口径打架；渐变对比度偏低 | `<TabsList>` 置于 `TodayHero` 上方，切至「计划」前后 `y=84px`（**`deltaPx: 0`**）；`本周进度 7%` / `已练 1 天` 在 Hero 与 `本周 vs 上周` 卡片完全一致 | ✅ 通过 |
| **训练计划与动作示范**（`WeeklyPlan` / `ExerciseDemoButton`） | 聚焦日卡不可折叠（`true → true`）；768px 同行折叠卡拉高至 `592px`；示范左下角 `正面` 角标压挡播放按钮 | 点击聚焦日卡可折叠（`beforeExpanded: "true" → afterFirstClick: "false"`）；768px 同行折叠「周二」紧凑高度 **`66px`**；示范角标移至左上角 **`top-1.5 left-1.5`** 并支持双帧暂停切换与失败「点击重试」 | ✅ 通过 |
| **动作替换** | 替换「哑铃卧推」返回同日已有的「哑铃肩上推举 / 哑铃三头臂屈伸」 | 为「哑铃卧推」提供 **3 个同肌群平替动作**（`哑铃上斜卧推`、`哑铃飞鸟`、`哑铃侧平举`），与当日动作 **0 重叠** | ✅ 通过 |
| **记组打卡与休息计时器** | `RestTimer` `z-50` 压挡弹层；`<main>` 无底部留白；脏草稿误点外遮罩直接丢数 | 记组 `20kg × 10` 后自动打卡并启动 `RestTimer`（**`zIndex: "40"`**），打开模态弹层时自动落于背景遮罩之下；聚焦自动全选 `'0'` 且脏草稿外点/`Esc` 弹提示拦截 | ✅ 通过 |
| **训练历史与身体数据**（`BodyData`） | 同日称重+反馈仅显示蓝点（橙点 `::before: none`）；390px 历史表裁掉 BMI 与删除列 | 同日 12 号并排渲染橙色称重点（**`rgb(249, 115, 22)`**）与蓝色反馈点（**`rgb(14, 165, 233)`**）；390px 下切换紧凑历史行、表单支持回车提交与保存 toast，零溢出 | ✅ 通过 |
| **每周反馈 / 营养建议 / 我的蜕变** | 390px 营养弹层严重溢出（`518px > 356px`）；768px 反馈双栏偏挤、标题与 `×` 重叠；第 4 周蜕变误显示「已坚持 1 周」 | 390px 营养弹层 **`scrollW = 356 === clientW = 356`**（0 溢出）；768px 反馈单栏排布且草稿按 `(week, cycleId)` 隔离、`maxLength={500}`；蜕变周数与计划周数对齐（单测与 E2E 回归覆盖） | ✅ 通过 |
| **设置与账号数据权**（`SettingsDialog`） | 打开即全选只读 `<input>` 邮箱；深色危险区对比度低 | 邮箱改用只读展示文本块（**`emailReadOnlyInputCount: 0`**）；深色危险区 `text-red-400` 清晰可辨；CSV 导出防护公式注入（CWE-1236） | ✅ 通过 |

---

## 四、桌面 / 平板 / 手机与深浅色检查

实机脚本与 `@visual` 套件对 `1440×900`（桌面）、`768×1024`（平板）、`390×844`（手机）深浅色页面与核心弹层做了 `document.documentElement.scrollWidth <= clientWidth` 横向溢出核查：

| 页面 / 弹层 | 视口 | 主题 | `scrollW / clientW` | 结果 |
|---|---|---|---|---|
| 今日首页（`#/today`） | `390×844` | 浅色 | `390 / 390` | ✅ 无溢出 |
| 训练计划（`#/plan`） | `768×1024` | 平板浅色 | `768 / 768` | ✅ 无溢出 |
| 数据与日历（`#/data`） | `390×844` | 浅色 | `390 / 390` | ✅ 无溢出 |
| 数据与趋势（`#/data`） | `768×1024` | 平板深色 | `768 / 768` | ✅ 无溢出 |
| 今日首页（`#/today`） | `1440×900` | 桌面深色 | `1440 / 1440` | ✅ 无溢出 |
| 今日首页（`#/today`） | `1440×900` | 桌面浅色 | `1440 / 1440` | ✅ 无溢出 |
| 营养建议弹层（`Nutrition`） | `390×844` | 浅色 | `356 / 356` | ✅ 修复后 0 溢出（原 `518 / 356`） |

---

## 五、Supabase 数据安全与仓库硬约束核查

1. **数据库与 Storage 策略代码核查**（[schema.sql](file:///Users/1024/ai-coding-projects/fitnessWeb/app/supabase/schema.sql)、[storage-exercise-demos.sql](file:///Users/1024/ai-coding-projects/fitnessWeb/app/supabase/storage-exercise-demos.sql)）：
   - `public.user_data` 已启用 `row level security`，策略 `to authenticated` 且采用 `(select auth.uid()) = user_id` initPlan 校验；约束校验 `jsonb_typeof(data) = 'object'` 与 `pg_column_size(data) <= 524288`（512KB），并具备服务端 `updated_at` 触发器与 `drop policy if exists` 幂等写法。
   - `storage.buckets` 限制 `exercise-demos` 单文件上限 **`5242880`（5MB）** 与 `array['video/mp4']`，读写删策略均按 `authenticated` / `anon` 严格收口。
   - [mirror-demos.mjs](file:///Users/1024/ai-coding-projects/fitnessWeb/app/scripts/mirror-demos.mjs) 已拦截 `sb_publishable_` 密钥、校验证明 key 白名单正则、强制 30s 超时与 `.tmp` 原子写入。
2. **客户端同步与安全防线**：
   - `loadError` 期间禁止自动跨周标脏写云；`dirty=1` 但本机缓存缺失/损坏时主动清除 `dirty` 并拉取远端防空覆写；`sync.ts` / `account.ts` 接入 `AbortSignal` 超时中止；跨标签 `storage` 事件监听在删号后立即中止挂起防抖写请求；旧版 `fitup:*` 迁移后即刻清理防跨号串数据。
   - 未向 `localStorage` 新增任何新 key，`fitupLocalKeys()` 删除权完整保留。
   - 生产构建产物 `app/dist/index.html` 仅预加载 `react` 与 `supabase` 分包，未提前下载 `recharts`。

---

## 六、控制台错误与网络请求核查

- **`console.error`**：**0 条**（整个多视口端到端交互巡检期间）
- **`pageerror`（未捕获 JS 异常）**：**0 条**
- **网络请求与降级观察**：
  - 打开动作示范弹窗时，浏览器先请求本地 mock `http://127.0.0.1:54321/storage/v1/object/public/exercise-demos/videos/male-Cardio-cardio-jumping-jacks-front.mp4`，因本地 mock 按约定返回 `404 JSON` 触发 `net::ERR_BLOCKED_BY_ORB` 后立即按预期回退请求 MuscleWiki 原链（关闭弹窗后原链挂起请求由浏览器取消报 `net::ERR_ABORTED`，属正常关闭取消行为）。
  - 所有用户数据 REST / Auth 请求均在 `127.0.0.1:54321` 完成，无非预期隐私数据外发。

---

## 七、优化前后关键截图对比

| 对比场景 | 优化前（Phase 3 基线截图） | 优化后（Phase 6 验收截图） | 改进要点 |
|---|---|---|---|
| OTP 6 格验证码（390 深色） | [02-auth-otp-390-dark.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/02-auth-otp-390-dark.png) | [final-auth-otp-390-dark.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/final-auth-otp-390-dark.png) | 补全第 2–6 格左边框、`role="status"` 与按邮箱绑定冷却 |
| 今日首页与 Tabs 导航（390 浅色 / 1440 深色） | [04-today-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/04-today-390-light.png) / [04-today-1440-dark.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/04-today-1440-dark.png) | [final-today-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/final-today-390-light.png) / [final-today-1440-dark.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/final-today-1440-dark.png) | `<TabsList>` 移至 Hero 上方消除切页跳动（`deltaPx: 0`）；`teal-800` 对比度提升；口径统一 |
| 平板计划网格与折叠（768 浅色） | [05-plan-tablet-768-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/05-plan-tablet-768-light.png) | [final-plan-tablet-768-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/final-plan-tablet-768-light.png) | `items-start` 消除 592px 空框拉伸（邻卡高 `66px`）；聚焦日卡支持折叠 |
| 动作示范弹层（390 浅色） | [06-plan-demo-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/06-plan-demo-390-light.png) | [final-plan-demo-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/final-plan-demo-390-light.png) | 角标移至左上 `top-1.5 left-1.5` 避让视频播放控件；标题区增 `pr-8` |
| 动作替换弹层（390 浅色） | [06-plan-swap-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/06-plan-swap-390-light.png) | [final-plan-swap-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/final-plan-swap-390-light.png) | 备选池补齐并过滤同日动作（3 个平替，0 重叠） |
| 记组打卡与休息计时器（390 深色） | [05-plan-mobile-390-dark.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/05-plan-mobile-390-dark.png) | [final-plan-mobile-390-dark.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/final-plan-mobile-390-dark.png) | `RestTimer` 降层 `z-40` + `<main>` 增 `pb-24`；不遮挡模态弹窗 |
| 数据日历与历史（390 浅色 / 768 深色） | [07-data-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/07-data-390-light.png) | [final-data-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/final-data-390-light.png) / [final-data-768-dark.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/final-data-768-dark.png) | 同日橙点+蓝点并排展示；390px 紧凑行零裁切 |
| 每周反馈与营养弹层（768 / 390 浅色） | [08-feedback-768-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/08-feedback-768-light.png) / [09-nutrition-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/09-nutrition-390-light.png) | [final-feedback-768-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/final-feedback-768-light.png) / [final-nutrition-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/final-nutrition-390-light.png) | 营养表格 0 横向溢出（`356 = 356`）；反馈单栏 + 标题避让关闭按钮 |
| 设置与深色危险区（390 深色） | [10-settings-390-dark.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/10-settings-390-dark.png) | [final-settings-390-dark.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/final-settings-390-dark.png) | 去除只读邮箱全选高亮；提升危险区对比度 |

---

## 八、受阻未验项与上线前运维清单

1. **受阻说明（与 Phase 3 一致，无 `app/.env.local` 与测试 Supabase 凭据）**：
   - 未能在真实线上/测试 Supabase 项目中端到端实测：真实 6 位 OTP 邮件投递与有效期、Cloudflare Turnstile 真实 Token 校验、真实 PostgreSQL RLS 401/403 拒绝响应、真实 Supabase Storage 视频加载与 CORS 响应。
2. **合并 / 上线操作建议**：
   - 在 Supabase SQL Editor 中执行已加固的 [schema.sql](file:///Users/1024/ai-coding-projects/fitnessWeb/app/supabase/schema.sql) 与 [storage-exercise-demos.sql](file:///Users/1024/ai-coding-projects/fitnessWeb/app/supabase/storage-exercise-demos.sql)。
   - 使用测试/生产 `SUPABASE_SERVICE_ROLE_KEY` 执行 `npm run mirror:demos` 同步 73 项示范视频，并通过真实测试账号完成 OTP、Turnstile 与保活工作流（[keepalive.yml](file:///Users/1024/ai-coding-projects/fitnessWeb/.github/workflows/keepalive.yml)）首轮 HTTP 200 验证。
   - **P3 长期演进建议**（按 [07-improvement-roadmap.md](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/07-improvement-roadmap.md) 第五节排期）：按触发制与后续版本规划推进 `P3-1`（IA 微调）、`P3-2`（领域与营养模型升级 / `demos.ts` 索引拆分 / QR 图压缩）与 `P3-3`（`noUncheckedIndexedAccess` 渐进开启与 Turnstile 线上开关激活）。

---

## 九、合并 `origin/main`（PR #69 / #70）冲突消解与重验记录

- **合并策略**：将 `origin/main`（`ed86dc3`）合入 `feature/ai-product-review`，保留 **PR #69**（新老用户登录文案区分 + `authHistory.ts`）与 **PR #70**（`keepalive.mjs` + `keepalive_ping` 心跳表）的同时保留本分支全部 `P0–P2` 修复与 `user_data` 约束加固；调整 [p2Batch5.test.tsx](file:///Users/1024/ai-coding-projects/fitnessWeb/app/src/test/p2Batch5.test.tsx) 对齐 `keepalive.mjs` 与 `keepalive_ping`。
- **合并后重验结果**：
  - `cd app && npm run lint` / `npm run test:types`：0 error
  - `cd app && npm run test`：**47 个测试文件 / 494 个用例全绿**（已同步至 [README.md](file:///Users/1024/ai-coding-projects/fitnessWeb/README.md) 四处及 [TODO.md](file:///Users/1024/ai-coding-projects/fitnessWeb/TODO.md)）
  - `cd app && VITE_SUPABASE_URL=https://placeholder.supabase.co VITE_SUPABASE_ANON_KEY=placeholder npm run build`：通过（`3.68s`，`index` `77.66 kB` / gzip `25.19 kB`）
  - `cd app && npm run test:e2e` × 3（**6 / 6**）、`npm run test:offline`（**4 / 4**）、`npm run test:visual`（**6 / 6**，含 `visual-auth-copy.spec.ts` 2 条）全绿
