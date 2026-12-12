# FitUp 全流程审查与优化计划（00-review-plan）

> 制定时间：2026-12-12  
> 适用范围：第二阶段（五角色独立源码审查）至第六阶段（最终验收）

---

## 一、交付物规划（`docs/ai-review/`）

| 阶段 | 输出文件 | 说明 |
|---|---|---|
| 第一阶段 | `docs/ai-review/00-project-map.md` | 项目结构、路由、组件、业务、状态、DB/RLS、认证、测试、CI 测绘（✅ 已生成） |
| 第二阶段（规划） | `docs/ai-review/00-review-plan.md` | 本审查计划文档 |
| 第二阶段（PM） | `docs/ai-review/01-pm-review.md` | 产品经理审查报告 |
| 第二阶段（UI/UX） | `docs/ai-review/02-uiux-review.md` | UI/UX 设计师审查报告 |
| 第二阶段（前端架构） | `docs/ai-review/03-frontend-arch-review.md` | 前端架构师审查报告 |
| 第二阶段（后端数据） | `docs/ai-review/04-backend-data-review.md` | 后端与数据工程师审查报告 |
| 第二阶段（QA） | `docs/ai-review/05-qa-review.md` | QA 测试工程师审查报告 |
| 第三阶段 | `docs/ai-review/06-browser-experience.md` + `docs/ai-review/screenshots/` | Playwright 真实运行体验、多视口（1440×900 / 768×1024 / 390×844）× 深浅色截图与问题记录 |
| 第四阶段 | `docs/ai-review/07-improvement-roadmap.md` | 统一问题清单与 P0–P3 优化路线图 |
| 第五阶段 | `docs/ai-review/08-implementation-log.md` | 基于 `feature/ai-product-review` 分支的小批次改造与验证日志 |
| 第六阶段 | `docs/ai-review/09-final-acceptance.md` | 最终全量回归、安全复核与前后截图对比验收报告 |

---

## 二、第二阶段：五角色独立审查计划

> 原则：所有结论必须附上源码文件/行号证据，区分「确定问题」「潜在风险」「优化建议」，先审查不改业务代码。

### 1. 产品经理（`01-pm-review.md`）
- **核心关注文件**：`pages/Auth.tsx`、`pages/Onboarding.tsx`、`pages/Home.tsx`、`sections/Overview.tsx`、`sections/WeeklyPlan.tsx`、`sections/Feedback.tsx`、`sections/Nutrition.tsx`、`lib/planEngine.ts`、`lib/store.ts`。
- **审查重点**：
  - 新用户首访转化路径：邮箱 OTP → 2 步引导 → 首周预览 → 第 1 周使用闭环是否存在断点或认知负担。
  - 老用户长期留存：跨周自动推进（`weeksBetween`）、每周反馈闭环（完成度自动计算与 `shouldOfferWeekAdvance` 阈值）、动作替换、训练顺延、数据导出与删号权益。
  - 边界与口径一致性：`EXERCISE_LOG_CAP=30`、跨周记组保留规则（`upsertExerciseLog` 注释与 UI 提示是否一致）、休息日引导逻辑。

### 2. UI/UX 设计师（`02-uiux-review.md`）
- **核心关注文件**：`index.css`、`App.css`、`TodayHero.tsx`、`Overview.tsx`、`WeeklyPlan.tsx`、`BodyData.tsx`、`Feedback.tsx`、`Nutrition.tsx`、`ExerciseDemoButton.tsx`、`SetLogMiniTrend.tsx`、`TransformationDialog.tsx`、`SettingsDialog.tsx`。
- **审查重点**：
  - 信息架构与视觉层级：3 Tab 布局与弹层降级是否合理，页面密度与首屏焦点。
  - 三端响应式适配与交互热区：桌面（1440×900）、平板（768×1024）、手机（390×844）下表格、日历、图表、弹层滚动与 44px 触控热区。
  - 深浅色主题对比度、动效降级（`prefers-reduced-motion`）、加载骨架/空态/错误态引导。

### 3. 前端架构师（`03-frontend-arch-review.md`）
- **核心关注文件**：`App.tsx`、`main.tsx`、`pages/Home.tsx`、`sections/WeeklyPlan.tsx`（1039 行）、`lib/planEngine.ts`（873 行）、`lib/demos.ts`（1005 行）、`lib/store.ts`（830 行）、`components/ErrorBoundary.tsx`、`vite.config.ts`。
- **审查重点**：
  - 组件拆分与耦合度：`Home.tsx` / `WeeklyPlan.tsx` / `Onboarding.tsx` 职责边界与可维护性（注意 `TODO.md` 中对巨型文件拆分的既有决策边界）。
  - 状态同步与渲染性能：防抖 effect 竞态、大数据量下的 `useMemo` 粒度、Recharts/视频/HTML 转图片等重资源的按需加载策略。
  - 类型安全、错误边界与异常恢复（`ErrorBoundary`、`ChunkLoadError`、StrictMode 双跑防御）。

### 4. 后端和数据工程师（`04-backend-data-review.md`）
- **核心关注文件**：`supabase/schema.sql`、`supabase/storage-exercise-demos.sql`、`src/lib/supabase.ts`、`src/lib/sync.ts`、`src/lib/store.ts`、`src/lib/account.ts`、`src/pages/Auth.tsx`、`components/TurnstileWidget.tsx`、`scripts/mirror-demos.mjs`、`.github/workflows/keepalive.yml`。
- **审查重点**：
  - 数据库与 RLS 安全：`user_data` 单行整文档 JSONB 模型的并发覆盖风险（LWW）、`auth.users` 与 `user_data` 删号清理闭环、Storage bucket 策略。
  - 认证与防刷：OTP 冷却持久化绕过面、Turnstile 未配置时的降级边界与线上待办风险。
  - 离线/弱网同步一致性：`loadError` 期间禁止自动 upsert 约束、`dirty` 标记状态机、`sanitizeRemoteUserData` schema 演进兼容性、超时未取消底层请求带来的并发隐患。

### 5. QA 测试工程师（`05-qa-review.md`）
- **核心关注文件**：`app/src/test/*.test.{ts,tsx}`、`app/e2e/*.spec.ts`、`app/e2e/mock-supabase.mjs`、`app/playwright.config.ts`、`.github/workflows/ci.yml`。
- **审查重点**：
  - 单测与 E2E 覆盖盲区：对比核心用户路径（含平板视口 `768×1024`、边界输入、切号/多标签页并发、视频降级失败路径、CSV/JSON 导入导出往返、营养建议计算边界）。
  - Mock 与真实环境差异：`mock-supabase.mjs` 与真实 Supabase Auth/PostgREST/RLS 行为的拟合度与缺口。
  - 自动化稳定性：串行依赖、时间敏感测试（`date-fns`/周切换/倒计时）的确定性保障。

---

## 三、第三阶段：Playwright 浏览器实测矩阵

### 3.1 环境模式划分
1. **本地 Mock 模式（无外部依赖，可直接执行）**：
   - 使用 `playwright.config.ts` 自带的 `mock-supabase.mjs` (`127.0.0.1:54321`) + `vite` (`127.0.0.1:3100`)。
   - **前提条件**：需要授权绕过命令沙箱端口限制（`BypassSandbox: true`）以允许本地进程监听与访问 `127.0.0.1:3100` / `54321`。
   - **可测流程**：OTP 登录、新用户 2 步引导与首周预览、今日总览、每周计划、动作替换、训练打卡与记组、身体数据、每周反馈、营养建议、设置与导出、离线/弱网降级。
2. **真实 Supabase 测试环境（受阻项，需外部配置）**：
   - 若需验证真实 Supabase Auth 邮件验证码、真实 Turnstile、真实 RLS 读写与 Storage 视频镜像，需要提供独立测试项目凭据（`app/.env.local`）及专用测试邮箱/接收方式。
   - **未提供前先用本地 Mock 模式完成全量 UI/交互/视口/主题实测，真实后端联调项明确标为「受阻/待配置」。**

### 3.2 视口与主题覆盖矩阵
- 视口：`1440×900`（桌面）、`768×1024`（平板）、`390×844`（手机）
- 主题：`light`（浅色）、`dark`（深色）
- 覆盖页面/状态：登录页（邮箱/OTP）→ 新用户引导（第 1 步/第 2 步/计划预览）→ 今日页 → 计划页（含记组弹窗、动作替换、示范视频、顺延）→ 数据页（趋势图、称重表、训练日历）→ 每周反馈弹层 → 营养建议弹层 → 设置/CSV/蜕变弹层 → 离线横幅态。

---

## 四、第四至六阶段推进规则

1. **路线图合拢（第四阶段）**：汇总 5 份审查报告 + 浏览器实测结果，按 P0–P3 排序输出 `docs/ai-review/07-improvement-roadmap.md`，经用户确认改造清单后再动手改代码。
2. **分支与小批次改造（第五阶段）**：从 `main` 切出 `feature/ai-product-review`（或按项目约定遵循分支规范），每次只改一个独立任务，严格执行「改动前基准截图 + 改后单测/lint/build/Playwright 回归 + 更新 `08-implementation-log.md`」。
3. **最终验收（第六阶段）**：对齐 `AGENTS.md` 硬门禁（`lint` 0 error、`test` 全绿、`build` 通过、`@smoke` 连跑 3 次全绿 + 对应专项 suite + 截图前后对比），生成 `docs/ai-review/09-final-acceptance.md`。
