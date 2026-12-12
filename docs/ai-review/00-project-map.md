# FitUp 项目架构与状态测绘（00-project-map）

> 测绘时间：2026-12-12  
> 仓库路径：`/Users/1024/ai-coding-projects/fitnessWeb`  
> 当前分支：`main`（超前 `origin/main` 2 个提交，工作区干净，无未提交修改）  
> 最近提交：`fb01bf8` (`docs: 同步教学视频全覆盖说明与镜像补传待办`)、`0816602` (`fix: 补齐全部 73 个动作 MuscleWiki 视频源并修复视频首帧超时降级`)

---

## 1. Git 与项目基线状态

| 项目 | 现状 |
|---|---|
| 当前分支 | `main`（无其他本地/远程功能分支） |
| `git status` | `working tree clean`（无未提交用户修改） |
| 与远端关系 | `ahead of 'origin/main' by 2 commits`（`0816602`、`fb01bf8`） |
| 应用版本 | `app/package.json`：`name: "fitup"`, `version: "0.1.0"`, `license: "Apache-2.0"` |
| 环境配置文件 | 仅存在 `app/.env.example`，**不存在** `app/.env` / `app/.env.local` |
| 已有审查/过程目录 | `review-2026-11-03/`（历史 UI 审查）、`docs/2026-*.md`、`docs/e2e-screenshots/` |

> **Git 安全建议**：第一阶段与第二阶段审查仅产出 `docs/ai-review/` 下的审查文档与截图，不修改业务代码；进入第五阶段改造前，按要求新建独立分支 `feature/ai-product-review`。

---

## 2. 项目目录结构

仓库采用「根文档/CI + `app/` 子目录工程」结构：

```text
fitnessWeb/
├── .github/
│   ├── workflows/
│   │   ├── ci.yml                # check (lint/test/build) → GitHub Pages deploy / PR e2e
│   │   └── keepalive.yml         # 每日 UTC 01:00 探测 Supabase REST，防止免费版暂停
│   ├── PULL_REQUEST_TEMPLATE.md
│   └── ISSUE_TEMPLATE/
├── AGENTS.md                     # 工作区级协作协议、硬门禁、backlog 与决策记录
├── DEPLOY.example.md             # GitHub Pages + Supabase + Turnstile + SMTP 部署指南
├── README.md                     # 项目总览与命令说明
├── TODO.md                       # 当前待办与已完成 PR 基线
├── docs/                         # 历史方案文档、promo 图、e2e 截图留档、ai-review/
├── review-2026-11-03/            # 历史单次 UI 审查记录与截图
└── app/                          # 前端应用主工程（所有 npm 脚本在此目录执行）
    ├── .env.example
    ├── index.html                # zh-CN 入口，Vite 挂载 #root
    ├── package.json              # React 19, Vite 7, TS 5.9, Tailwind 3, Vitest 4, Playwright 1.65
    ├── playwright.config.ts      # 双 webServer（mock-supabase:54321 + vite:3100）
    ├── vite.config.ts            # base: './'，分包 react + supabase，dev 启用 inspectAttr
    ├── vitest.config.ts          # 合并 vite.config，jsdom 环境，仅扫 src/test/**/*.test.{ts,tsx}
    ├── e2e/                      # Playwright 用例（9 个 spec / 11 例）+ mock-supabase.mjs + helpers.ts
    ├── public/                   # favicon.svg, wechat-group-qr.png
    ├── scripts/                  # mirror-demos.mjs（镜像教学视频到 Supabase Storage）
    ├── supabase/                 # schema.sql, storage-exercise-demos.sql
    └── src/
        ├── App.tsx               # 顶层登录态闸门（AppSplash / Auth / Home）
        ├── main.tsx              # StrictMode + ErrorBoundary + ThemeProvider + HashRouter
        ├── index.css / App.css
        ├── types/index.ts        # 全局领域类型定义
        ├── hooks/                # useAuth.ts, useCountUp.ts, use-mobile.ts
        ├── pages/                # Auth.tsx, Onboarding.tsx, Home.tsx
        ├── sections/             # 懒加载功能区块（Overview, WeeklyPlan, BodyData, Feedback, Nutrition）
        ├── components/           # 11 个业务组件 + ui/ 下 23 个 shadcn/ui (Radix) 组件
        ├── lib/                  # 17 个核心业务逻辑/同步/规则引擎/工具模块
        └── test/                 # 34 个 Vitest 单测文件（407 例）+ setup.ts
```

---

## 3. 页面与路由架构

路由使用 `HashRouter`（适配 GitHub Pages 静态托管，刷新深链接不触发 404）。

1. **顶层闸门（`app/src/App.tsx`）**：
   - 使用单个 `useAuth()` 实例管理会话，避免多实例状态分裂。
   - `<Route path="*">` 按状态分发：
     - `loading === true` → `<AppSplash tip="正在恢复登录状态…" />`
     - `user === null` → `<Auth sendOtp={sendOtp} verifyOtp={verifyOtp} />`
     - `user !== null` → `<Home key={user.id} user={user} signOut={signOut} />`（通过 `key={user.id}` 保证切换账号时完整重建页面状态树）。
2. **引导拦截（`app/src/pages/Home.tsx`）**：
   - `needsOnboarding({ ready, onboarded: profile.onboarded })` 为真时，直接渲染全屏 `<Onboarding />`（新用户 2 步画像收集 + 第 1 周计划预览；老用户迁移带历史画像预填）。
3. **主界面 Tab 路由（`Home.tsx`）**：
   - 一级导航收敛为 3 个 URL 同步的 Tab，由 `tabFromPath(location.pathname)` 解析，未知路径及根路径 `#/` 回落到 `'today'`：
     - `#/today` → `Overview`（今日总览：体重/BMI/蛋白质卡片、本周 vs 上周对比、训练摘要、关键提醒、蜕变报告入口、重新定制入口、反馈与营养弹层入口）
     - `#/plan` → `WeeklyPlan`（周一至周日计划、动作打卡、训记式记组弹窗 + 迷你趋势 + PR 徽标、动作替换、动作示范视频弹窗、顺延训练日、完成本周/沿用进入下周）
     - `#/data` → `BodyData`（Recharts 体重/体脂双轴趋势图（7 天 / 30 天 / 全部，按天聚合）、称重录入与历史明细表、中文训练月历）
4. **二级弹层（Dialog / AlertDialog）**：
   - **每周反馈**：`<Feedback />`（在 `Home.tsx` 内懒加载于 `<Dialog>`，草稿状态 `feedbackDraft` 提升至 `Home` 层防止关闭丢失）
   - **营养建议**：`<Nutrition />`（在 `Home.tsx` 内懒加载于 `<Dialog>`）
   - **意见反馈**：`<FeedbackDialog />`（登录页与主菜单共用，`mailto` + 复制 + 微信群二维码折叠）
   - **账号设置**：`<SettingsDialog />`（邮箱展示、JSON 导出、CSV 导出入口、输入邮箱确认删号）
   - **CSV 导出弹窗**：`Home.tsx` 内置 Dialog（体重、训练记录、本周打卡 3 张表）
   - **个人蜕变报告**：`<TransformationDialog />`（在 `Overview.tsx` 内触发，支持 `html-to-image` 导出图片）
   - **动作示范 / 记组记录 / 动作替换**：在 `WeeklyPlan.tsx` 内触发

---

## 4. 组件体系

| 层次 | 文件 | 核心职责 |
|---|---|---|
| 全局壳层 | `ErrorBoundary.tsx` | 捕获渲染异常与动态分包加载失败（ChunkLoadError 自动刷新兜底） |
| 全局壳层 | `AppSplash.tsx` | 会话恢复与云端首次同步过渡页 |
| 全局壳层 | `ThemeToggle.tsx` | 基于 `next-themes` 的深浅色切换按钮 |
| 登录安全 | `TurnstileWidget.tsx` | 显式加载 Cloudflare Turnstile 脚本（仅当配置 `VITE_TURNSTILE_SITE_KEY` 时渲染） |
| 今日核心 | `TodayHero.tsx` | 今日作战卡（完整态在 `#/today`，紧凑态在 `#/plan` / `#/data`）；休息日自动导向下次训练日 |
| 训练辅助 | `RestTimer.tsx` | 挂在 `Home` 层的组间休息悬浮倒计时器（切 Tab 不中断，结束触发提示音/toast） |
| 训练辅助 | `ExerciseDemoButton.tsx` | 动作教学弹窗（双视角视频 + `poster` + 超时降级双帧图片轮播 + 中文步骤） |
| 训练辅助 | `SetLogMiniTrend.tsx` | 记组弹窗内纯 SVG 迷你折线图（最近场次最大重量 + PR 徽标） |
| 统计/运营 | `TransformationDialog.tsx` | 多周训练成果与本周力量 PR 摘要弹窗 |
| 账号/反馈 | `SettingsDialog.tsx`、`FeedbackDialog.tsx` | 账号设置与删号二次验证、意见反馈表单 |
| 基础组件 | `components/ui/*.tsx`（23 个） | 基于 Radix UI + Tailwind CSS 3 + CVA 的 shadcn/ui 组件库 |

---

## 5. 核心业务模块（`app/src/lib/`）

| 模块 | 职责与关键逻辑 |
|---|---|
| `store.ts` | 云端/本地统一状态中心（`useCloudStorage`）、脏数据清洗（`cleanExerciseLogMap`）、`EXERCISE_LOG_CAP=30`、负荷类型推断（`inferLoadType`）、周进度（`calcWeekProgress`）、训练顺延（`rescheduleTrainingDay`）、日历活跃度（`bumpActivity`）、跨周计算（`weeksBetween`） |
| `sync.ts` | Supabase `user_data` 读写封装（`loadUserData` 使用 `.limit(1)` 区分「空行」与「读失败」，`saveUserData` 整文档 upsert）、`sanitizeRemoteUserData` 运行时字段兜底、8s 超时控制（`LOAD_TIMEOUT_MS` / `SAVE_TIMEOUT_MS`）、旧版 `fitup:*` 迁移读取（`readLegacyData`） |
| `supabase.ts` | 根据 `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` 创建客户端；未配置时导出 `null` 供 `Auth.tsx` 降级提示 |
| `planEngine.ts` | 个性化规则引擎：`POOL` 动作库、`INJURY_SUBSTITUTES` 伤病平替、`splitMuscleGroups`、`tuneByGoal`、`computeProgression`（每 2 周递增 + 上周难度调节）、`buildWeekPlanFromProfile`、`buildNextWeekPlan`、`listAlternatives` |
| `planDiff.ts` | 新旧 `WeekPlan` 差异对比（过滤同日替代动作与顺延重排差异，仅展示真实引擎调量/换动作） |
| `demos.ts` / `demoUrls.ts` / `demoGaps.ts` | 73+ 动作示范媒体配置（优先 Supabase Storage `exercise-demos/videos/*.mp4`，404/未配置回退 MuscleWiki 原链，再降级 `free-exercise-db` 静态/双帧图） |
| `setLogTrend.ts` | 场次最大重量、近期场次曲线点、历史最高重量与新 PR 判定 |
| `weightChart.ts` | 体重记录同日去重排序键（`weightEntryKey`）与按天聚合逻辑（`dailyChartData`） |
| `weekCompare.ts` | 本周 vs 上周三项指标对比（完成度、训练天数、体重） |
| `transformation.ts` | 跨周体重/体脂/BMI 变化、平均完成率、本周 Epley/Brzycki 类估算 1RM 排行前 3 |
| `exportCsv.ts` | 带 UTF-8 BOM + CRLF 的体重、训练记录、本周打卡 CSV 导出 |
| `account.ts` | JSON 全量导出、`fitupLocalKeys` 清理清单、`deleteAccount` 安全删号编排（必须 `flush` 成功才允许 `deleteCloudRow`） |
| `feedback.ts` | 意见反馈文本拼接与 `mailto:` URI 构造 |
| `useCountdown.ts` | 基于 `Date.now()` 目标时间戳的防漂移倒计时 Hook |
| `celebrate.ts` | `canvas-confetti` 打卡/完成日/完成周彩带动效 |

---

## 6. 状态管理与离线同步机制

- **状态模型**：`CloudState` 包含 7 个顶层数据域：`profile`、`weekPlan`、`checks`、`weights`、`feedbacks`、`setLogs`、`activity`。
- **同步与隔离策略**：
  1. **本地缓存按用户隔离**：`fitup:u:${userId}` 存储完整 JSON 快照，`fitup:u:${userId}:dirty` 标记未上云状态（通过 `useSyncExternalStore` 订阅驱动 UI 横幅）。
  2. **防呆写保护（硬约束）**：
     - 首次拉取云端失败（`loadError != null`）时，允许用户继续使用并写入本地缓存 + 置 `dirty`，但**严禁自动 upsert 云端**，防止旧缓存覆盖云端新数据。
     - 800ms 防抖写入云端时使用 `stateRef.current === snapshot` 校验，仅当保存期间未发生新修改时才清除 `dirty`。
     - 冲突策略为整文档 **Last-Write-Wins**；当本机带 `dirty` 启动时，跳过远端拉取直接就绪并重推本地快照；若已有本机未同步改动且拉取远端时，`mergeRemoteState(..., protectLocal=true)` 仅补全本机 `undefined` 域。
  3. **账号切换与退出**：退出登录先 `flush()`，成功才清本机当前账号缓存；删号则严格遵循 `flush -> deleteCloud -> clearLocal -> signOut`。
  4. **localStorage Key 约束**：项目严格限制不随意新增 `localStorage` key，且所有 FitUp key 必须纳入 `fitupLocalKeys()`（OTP 60s 重发冷却使用 `sessionStorage` key `fitup:otp-cooldown-until`）。

---

## 7. 数据库结构、RLS 与 Supabase 接口

### 7.1 数据库表（`app/supabase/schema.sql`）

- **`public.user_data`**：
  - `user_id uuid primary key references auth.users(id) on delete cascade`
  - `data jsonb not null default '{}'::jsonb`
  - `updated_at timestamptz not null default now()`
- **RLS 策略**：
  - 已启用 `alter table public.user_data enable row level security;`
  - 策略 `"users manage own row"`：`for all using (auth.uid() = user_id) with check (auth.uid() = user_id)`

### 7.2 存储桶（`app/supabase/storage-exercise-demos.sql`）

- 公开桶 `exercise-demos`，策略 `"exercise demos public read"` 允许 `public` 角色 `SELECT`。

### 7.3 前端调用的 Supabase 接口

| 分类 | 调用方式 | 说明 |
|---|---|---|
| Auth 会话 | `supabase.auth.getSession()` / `onAuthStateChange()` / `signOut()` | 恢复与监听登录态、退出登录 |
| Auth 登录/注册 | `supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true, captchaToken? } })` | 无密码 6 位 OTP，自动创建新用户 |
| Auth 验证 | `supabase.auth.verifyOtp({ email, token, type: 'email' })` | 校验 6 位邮箱验证码 |
| PostgREST 读 | `from('user_data').select('data').eq('user_id', userId).limit(1)` | 用数组结果区分空用户与网络/权限错误 |
| PostgREST 写 | `from('user_data').upsert({ user_id, data, updated_at })` | 整文档持久化 |
| PostgREST 删 | `from('user_data').delete().eq('user_id', userId)` | 删号时清除用户数据行（`auth.users` 行不从前端删） |
| Storage 读 | 拼接 `${VITE_SUPABASE_URL}/storage/v1/object/public/exercise-demos/videos/${key}.mp4` | 视频元素直接加载，失败回退 MuscleWiki |

---

## 8. 用户认证流程

- 登录入口：`app/src/pages/Auth.tsx`（Passwordless 邮箱 OTP）。
- 流程：① 输入邮箱格式校验（`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`）→ 若配置 `VITE_TURNSTILE_SITE_KEY` 则要求先完成 Turnstile 人机验证 → 调用 `sendOtp` → 触发 60 秒冷却（写入 `sessionStorage` 防刷新绕过）；② 输入 6 位 OTP（支持满 6 位自动提交 `onComplete` 与按钮提交，带 `verifyingRef` 防重入）。
- 注意事项：`TODO.md` 记载 Cloudflare Turnstile 前端代码已接入，但线上生产环境开关仍处于待办状态；未配置 `VITE_TURNSTILE_SITE_KEY` 时跳过人机组件。

---

## 9. 测试体系与当前验证状态

| 层级 | 工具与位置 | 规模与本次验证结果 |
|---|---|---|
| 静态检查 | ESLint (`npm run lint`) + TypeScript (`tsc -b` in `build`) | `npm run lint` **0 error 通过** |
| 单元/组件测试 | Vitest 4.1.10 + Testing Library (`app/src/test/*.test.{ts,tsx}`) | **34 个文件 / 407 个测试全部通过**（耗时约 8.1s，不连外网） |
| E2E 冒烟 (`@smoke`) | Playwright 1.65.0 (`app/e2e/*.spec.ts`) | 4 条用例（登录引导、计划记组与计时器、Tab 路由与返回刷新、反馈下周预览） |
| E2E 弱网/离线 (`@offline`) | Playwright + `e2e/mock-supabase.mjs` 故障注入 | 3 条用例（断网写入与恢复重推、删号后防重放、慢网超时不卡 splash） |
| E2E 视觉截图 (`@visual`) | Playwright 390×844 / 1440×900 × 深浅色 | 4 条用例（用于留档截图） |

---

## 10. 部署配置与 CI/CD

- **构建配置**：`app/vite.config.ts` 设置 `base: './'`，手动拆分 `react` 与 `supabase` 两个基础 chunk，使 `recharts` 跟随懒加载的 `BodyData` 按需下载；生产构建自动剔除 `kimi-plugin-inspect-react`。
- **CI/CD（`.github/workflows/ci.yml`）**：
  - `check` job：Node 22，`npm ci` → `npm run lint` → `npm run test` → `npm run build`（构建期注入占位 Supabase URL/Key）。
  - `deploy` job：仅 `main` 分支通过 `check` 后执行，注入 GitHub Secrets（`VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`、`VITE_TURNSTILE_SITE_KEY`）构建并部署 `app/dist` 至 GitHub Pages。
  - `e2e` job：仅在 `pull_request` 触发，安装 Chromium 并串行执行 `test:e2e` 与 `test:offline`。
- **Supabase 保活（`.github/workflows/keepalive.yml`）**：每天 UTC 01:00 请求 `/rest/v1/user_data?select=user_id&limit=1` 防止免费版休眠。
