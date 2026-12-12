# FitUp QA 测试工程师审查报告（05-qa-review）

> 审查角色：QA 测试工程师  
> 审查时间：2026-12-12  
> 审查依据：实际运行 `npm run lint` 与 `npm run test`（407 例），审计全部 34 个单测文件、9 个 E2E spec、`e2e/mock-supabase.mjs`、`playwright.config.ts`、`vitest.config.ts`、`tsconfig.app.json` 与 `.github/workflows/ci.yml`。

---

## 一、确定问题（Confirmed Issues / Gaps）

### QA-C1 · `store.test.ts` 存在整块重复测试，导致对外单测口径虚高 5 例【P2】
- **位置**：`app/src/test/store.test.ts:233-255` 与 `app/src/test/store.test.ts:659-681`
- **证据**：`describe('parseSetTarget', ...)` 的 5 条完全一致的测试用例在同一个文件中重复定义了两次。`README.md:15` 与 `TODO.md:4` 统计的 **407** 例中，实际唯一测试用例为 **402** 例。
- **改进方案**：移除第 656–681 行重复块；待本轮补齐新单测后，按 `AGENTS.md` 硬门禁同步更新 `README.md` 四处口径与 `TODO.md`。
- **风险与工作量**：极低风险 · 极小工作量（5 分钟）。

### QA-C2 · 核心页面与通用组件存在大面积单测覆盖盲区【P1】
- **位置与缺失清单**：
  1. **`Onboarding.tsx`（488 行，零单测）**：`isBasicsValid` 越界提示、`sport` 切换对 `trainDaysPerWeek` 上限（6→5）与 `sportHours` 联动、`previewQuick`（`quick: true` vs `false`）、老用户 `existing` 直提交与 `onCancel`/`embedded` 均未覆盖。
  2. **`Home.tsx`（552 行，仅切号被 `accountSwitch.test.tsx` 间接覆盖）**：`rolledOver` 单周/多周跨周、`migrated` 迁移提示、`syncError` 常驻/自动取消 toast、`window` `online` 事件按 `loadError/syncError/pendingCount` 触发 `retry`、老用户 `isLegacyMigration` 产生新 `cycleId`、`handleRebuild`、`TodayHero` `onStart` 休息日导向、`feedbackDraft` 跨弹层保留及 CSV 导出异常分支均未单测。
  3. **`Auth.tsx` 异常与重发链路缺失**：`!supabase` 降级提示页、实时非法邮箱报错显示、Turnstile 加载失败错误、`handleResend` 冷却后重发、`handleVerify` 验证失败清空输入与 `verifyingRef` 并发拦截、`backToEmail` 均未测试。
  4. **`App.tsx` & `useAuth.ts` 缺失路径**：`loading=true` 渲染 `<AppSplash>`、`verifyOtp`（含 error 透传）、`signOut`、`!supabase` 守卫均未覆盖。
  5. **零单测基础组件/Hook**：`ErrorBoundary.tsx`（含 `isChunkLoadError` 与 `fitup:chunk-reload` 防死循环）、`TransformationDialog.tsx`（含 `!hasData` 空态与 `html-to-image` 导出成败）、`ThemeToggle.tsx`、`useCountUp.ts`（含 `prefers-reduced-motion`）、`celebrate.ts`、`use-mobile.ts`（未被任何源码引用）。
  6. **核心局部交互与底层分支盲区**：`sync.ts` 的 `loadUserData`（从未被独立单测直接 mock 测试）、`store.ts` 的 `rescheduleTrainingDay` 越界与仅剩周日返回 `null`、`BodyData.tsx` 月历翻页统计与删/改写体重、`Nutrition.tsx` 4 种目标热量与 `weight=0`、`ExerciseDemoButton.tsx` `AnimatedImg` 双帧轮播与全失败态、`RestTimer.tsx` 预设切换与取消。
- **改进方案**：新增 `onboarding.test.tsx`、`home.test.tsx`、`auth.test.tsx`、`errorBoundary.test.tsx`、`transformationDialog.test.tsx`、`syncLoad.test.ts` 等测试文件优先覆盖 P0/P1 高风险路径。
- **风险与工作量**：低风险 · 中高工作量（2.5–3 人天）。

### QA-C3 · `e2e/mock-supabase.mjs` 与真实 Supabase 存在关键保真度缺口（Storage 路由缺失穿透公网 + `DELETE` 无法故障注入）【P1】
- **位置**：`app/e2e/mock-supabase.mjs:105-132, 197-261`；`app/playwright.config.ts:40-43`
- **实测证据**：
  1. **Storage 服务缺失并穿透公网**：`playwright.config.ts:41` 设 `VITE_SUPABASE_URL: 'http://127.0.0.1:54321'`，但 `mock-supabase.mjs` 未处理 `/storage/v1/object/public/exercise-demos/...`，请求直接 404 并立即穿透请求公网 MuscleWiki / GitHub Raw，Storage 404 回退链路在离线/沙箱环境下未受控验证。
  2. **`DELETE` 未接入 `applyFault`（L252-256）**：`GET` 与 `POST/PUT/PATCH` 均调用了 `applyFault(res)`，唯独 `DELETE` 未调用，导致无法通过 E2E 测「删号时遇到断网 / 503 / 超时」的安全中止流程。
  3. **Auth/RLS/Turnstile 完全放行**：`POST /auth/v1/verify` 接受任意验证码；`userFromAuth` 无合法 token 时静默回落 `DEFAULT_EMAIL` 而非返回 `401`；`/rest/v1/user_data` 不校验 JWT `exp` 与 `sub === userId`（无法模拟 RLS 42501 或 token 过期）；`POST` 固定返回 `201 []` 无视 `Prefer` 头；`VITE_TURNSTILE_SITE_KEY` 为空导致 Turnstile 从未参与 E2E。
- **改进方案**：在 `DELETE /rest/v1/user_data` 补 `if (await applyFault(res)) return`；增加 `/storage/v1/...` 可控响应（本地极简测试视频或受控 404）；增加 Auth 错误码与 JWT `exp`/RLS 校验模拟开关。
- **风险与工作量**：低风险 · 中工作量（0.5–1 人天）。

### QA-C4 · E2E 端到端与视觉矩阵缺少平板视口与大量核心功能场景【P1】
- **位置**：`app/e2e/*.spec.ts`；`app/playwright.config.ts:25`
- **证据**：
  1. **缺失 `768×1024` 平板视口**：全部 `@visual` 仅测 `390×844` 与 `1440×900`，恰恰漏掉了 Tailwind `md:`（768px）双栏临界态；`@smoke` 仅在桌面 `1280×720` 下跑，未在 `390×844` 移动端跑交互验证。
  2. **未覆盖的高频业务 E2E**：动作替换（`换一个动作`）、今日顺延（`顺延今日训练`）、身体数据体重增删改与时间段切换（`@smoke` 中完全缺失）、营养建议与蜕变弹窗、重新定制计划与 `cycleId` 隔离、负重动作记组（默认引导为无器械，导致 `SetLogMiniTrend` 与 `新纪录` toast 从未在 E2E 触达）、Auth 非法输入/错误提示与 `退出登录`、`503` 错误模式下点击横幅「重试」按钮、动作示范 404 降级图与 CSV/JSON 下载事件。
- **改进方案**：扩展 `@smoke` / `@offline` 用例覆盖动作替换、体重 CRUD、负重记组与迷你趋势、退出登录、503 点击「重试」；`@visual` 增加 `768×1024` 平板视口。
- **风险与工作量**：低风险 · 中高工作量（1–1.5 人天）。

### QA-C5 · CI 流水线未落实 `AGENTS.md` 硬门禁，且直接推送 `main` 跳过全部 E2E【P1】
- **位置**：`.github/workflows/ci.yml:37-40, 77-98` 对照 `AGENTS.md:21-28`
- **证据**：`e2e` job 限定 `if: github.event_name == 'pull_request'`，`deploy` 仅 `needs: check`；直接推 `main` 或合入后不触发 E2E 即部署线上；CI 中仅跑单次 `test:e2e`，未执行 `AGENTS.md` 要求的「`@smoke` 连跑 3 次」；`@visual` 从未在 CI 执行；E2E 失败后未上传 `app/test-results/` 的 trace/截图 artifact。
- **改进方案**：让 `push` 到 `main` 也运行 `e2e` 并作为 `deploy` 前置依赖（或至少校验）；落实 `@smoke × 3` 连续跑；失败时 `actions/upload-artifact` 上传 `test-results/`；在 CI 运行非写仓库的 `@visual` 临时目录检查。
- **风险与工作量**：低风险 · 小工作量（0.5 人天）。

### QA-C6 · TypeScript 严格检查排除了全部测试文件与 E2E 代码【P2】
- **位置**：`app/tsconfig.app.json:34`（`"exclude": ["src/test"]`）；`app/tsconfig.node.json:25`；`app/package.json:9`
- **证据**：`npm run build` 中的 `tsc -b` 完全不检查 `src/test/`、`e2e/` 与测试配置文件。业务类型修改后，测试文件内的签名漂移无法在类型检查阶段拦截。
- **改进方案**：新增 `tsconfig.test.json` 并在 `package.json` / `ci.yml` 增加 `tsc -p tsconfig.test.json --noEmit`。
- **风险与工作量**：中低风险 · 小工作量（0.5 人天）。

---

## 二、潜在风险（Potential Risks）

### QA-R1 · 日期、星期几与时区未锁定，导致单测跨午夜脆性与 `@visual` 截图受执行日影响
- **位置**：`WeeklyPlan.tsx:554, 567, 684`、`Overview.tsx:97`、`weeklyPlan.setlog.test.tsx:76-86, 254, 455`、`weekCompare.test.ts:17-19`、`visual-t9-chart.spec.ts:25`、`visual-ui-polish.spec.ts`
- **分析**：E2E 固定引导生成周一/三/五训练，由于未用 Playwright `page.clock.install()` 锁定日期，周一、周二、周日运行 `@smoke` 与 `@visual` 时首屏卡片数量、展开卡片、周日提醒横幅和问候语均会变化；单测顶层求值 `new Date()` 与硬编码 `'2026-08-03'` 存在跨零点漂移风险。

### QA-R2 · `visual-t9-chart.spec.ts` 使用硬编码 `waitForTimeout(2000)` 等待图表动画
- **位置**：`app/e2e/visual-t9-chart.spec.ts:84`
- **分析**：在慢速 CI 机器上 2000ms 可能尚未完成折线绘制动画，而正常跑则固定白耗 8 秒。建议等待 Recharts SVG 路径长度稳定或测试下禁用动画。

### QA-R3 · `offline-write.spec.ts` 删号重登断言存在时序竞态与弱断言，且缺少 `afterEach` 故障复位
- **位置**：`app/e2e/offline-write.spec.ts:124-134`；`app/src/lib/store.ts:707-726`
- **分析**：`store.ts` 先 `saveUserData` 再 `setReady(true)` 再于下次 commit 写 `localStorage`。测试在轮询到云端行 `> 0` 后立即读 `readLocalCloud(page)`，此时 `relogin.cache` 可能尚为 `null`，而第 133 行写 `(relogin.cache?.setLogs as ...) ?? {}` 会对 `null` 假阳通过！应先 `expect.poll` 等 `cache !== null` 并断言 `not.toBeNull()`，且补充 `afterEach(() => setFault(request, 'none'))`。

### QA-R4 · 本地 `reuseExistingServer` 与沙箱端口绑定限制、测试文档写盘耦合
- **位置**：`app/playwright.config.ts:15-16, 30, 38`；`app/e2e/helpers.ts:103-114`；`app/src/test/writeDemoGapsDoc.test.ts`；`app/src/test/setup.ts`
- **分析**：`waitForCloudSync` 仅校验任意 row 有 `onboarded: true` 而未按指定邮箱过滤；`writeDemoGapsDoc.test.ts` 将测试运行与外部文档写盘耦合；`setup.ts` 缺少 `document.elementFromPoint` 默认 stub（目前仅 `turnstile.test.tsx` 临时打了补丁）。另需注意本地沙箱环境禁用回环端口监听时 Playwright `webServer` 会在 30s 超时。

### QA-R5 · E2E 仅测试 `vite dev`，生产构建分包与相对路径未端到端验收
- **位置**：`app/playwright.config.ts:34`；`app/vite.config.ts:15, 24-36`（已见 `TODO.md:74` 决定不增日常生产构建 E2E）
- **分析**：尊重 `TODO.md` 不拖慢日常 PR，但可在发版/合入主干前后做轻量 `vite preview` 资源无 404 校验，兜底 `base: './'` 与懒加载 chunk 路径。

---

## 三、优化建议（Optimization Suggestions）

1. **QA-O1 · 清理重复测试并补齐门禁/脚手架稳定性（P0）**：删去 `store.test.ts:659-681` 重复用例；在 `mock-supabase.mjs` 的 `DELETE` 补 `applyFault`；修复 `offline-write.spec.ts` `cache !== null` 竞态与 `afterEach`；把 `elementFromPoint` stub 移入 `setup.ts`；加强 `ci.yml` 的 `main` E2E 拦截与失败 artifact 上传。（1 人天）
2. **QA-O2 · 补全关键模块单测与测试类型检查（P1）**：补齐 `Onboarding`、`Home`、`Auth`、`ErrorBoundary`、`TransformationDialog`、`loadUserData` 单测；新增 `tsconfig.test.json`；配置 `@vitest/coverage-v8` 建立覆盖率基线。（2–2.5 人天）
3. **QA-O3 · 补齐全端/平板/负重/弱网 E2E 与确定性时钟（P1/P2）**：在 `mock-supabase.mjs` 模拟 Storage 404 回退、Auth 错误码与 JWT 过期；补全动作替换、顺延、体重 CRUD、负重记组、`503` 重试、`768×1024` 平板视口；引入 `page.clock` 固定 E2E 日期与消除 `waitForTimeout(2000)`。（1.5–2 人天）
