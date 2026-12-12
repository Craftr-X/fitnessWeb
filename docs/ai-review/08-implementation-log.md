# FitUp 优化实施日志（08-implementation-log）

> 分支：`feature/ai-product-review`  
> 约束遵守：每批次改动前均阅读涉改代码与上下游依赖、保留既有基准截图、改后执行 `lint` / `test` / `build` / Playwright 回归并更新本日志。

---

## 批次 1：P0 数据安全与稳定性热修（2026-12-12）

### 纳入任务
- `P0-1` · 读失败（`loadError`）期间禁止自动跨周推进
- `P0-2` · `dirty=true` 但本地缓存缺失/损坏时防止默认空状态覆写云端
- `P0-3` · 缓存与旧版数据统一结构清洗、迁移后清理 `fitup:*` 防串号、`todayPlan` 兜底与 6 处日期安全解析
- `P0-4` · `retry()` 并发编辑解锁死锁、`AbortSignal` 请求中止及多标签 `storage` 事件防删号复活
- `P0-5` · CSV 公式注入防护（CWE-1236）、体重表排序、`checksCsv` 日期兜底、延迟 `revokeObjectURL` 与清理 SQL 7 天宽限
- `P0-6` · `TurnstileWidget` 失效脚本清理与超时、`ErrorBoundary` 15s TTL 重载、`Onboarding`「先看计划」拦截校验与 `NaN` 防护

### 变更文件清单
- 新增：`app/src/lib/date.ts`、`app/src/test/p0Safety.test.tsx`
- 修改业务/工具：`app/src/pages/Home.tsx`、`app/src/pages/Onboarding.tsx`、`app/src/lib/store.ts`、`app/src/lib/sync.ts`、`app/src/lib/account.ts`、`app/src/lib/exportCsv.ts`、`app/src/lib/weightChart.ts`、`app/src/lib/weekCompare.ts`、`app/src/sections/Overview.tsx`、`app/src/sections/BodyData.tsx`、`app/src/sections/Feedback.tsx`、`app/src/components/TurnstileWidget.tsx`、`app/src/components/ErrorBoundary.tsx`
- 修改测试与文档：`app/src/test/sync.test.ts`、`app/src/test/useCloudStorage.test.ts`、`app/src/test/syncTimeout.test.ts`、`app/src/test/exportCsv.test.ts`、`docs/2026-10-18-account-data-rights.md`、`README.md`、`TODO.md`

### 验证结果
| 检查项 | 命令 | 结果 |
|---|---|---|
| ESLint | `cd app && npm run lint` | ✅ 0 error |
| 单元测试 | `cd app && npm run test` | ✅ **35 个文件 / 421 个用例全绿**（+14 个新增 P0 回归测试，含更新 `sync.test.ts:34` 非法 fixture 为合法 7 天计划并新增畸形过滤断言） |
| 类型检查与构建 | `cd app && npm run build` | ✅ `tsc -b && vite build` 通过（`index` chunk 514.60 kB，待批次 4 `P1-7` 处理分包） |
| E2E 冒烟（连跑 3 次） | `cd app && npm run test:e2e` × 3 | ✅ 3 轮均为 **4 / 4 通过**（9.1s / 9.3s / 8.7s） |
| E2E 弱网/离线 | `cd app && npm run test:offline` | ✅ **3 / 3 通过**（25.0s） |
| 实机交互截图复验 | Playwright 引导校验 + 全 Tab 巡检 | ✅ 清空年龄点「先看计划」拦截并提示「请检查基础信息填写是否合理」，`console.error` / `pageerror` 为 0；留档 `docs/ai-review/screenshots/after-batch1-onboarding-validation-390-light.png` |
| 约束检查 | `AGENTS.md` 硬约束 | ✅ 未新增任何 `localStorage` key、`fitupLocalKeys()` 保持完整、`loadError` 下绝不自动 upsert、README 四处单测口径同步至 421 |

---

## 批次 2：P1 核心路径与计算口径修复（2026-12-12）

### 纳入任务
- `P1-1` · 统一完成度 / 训练天数 / 坚持周数口径与多页面体重目标着色（`weekCompare` 复用 `calcWeekProgress` 排除 `rest` 日、`WeeklyPlan` 休息日打卡不计入 `activity`、`transformation` 在 `hasData` 下取 `Math.max(weekPlan.week, feedbacks.length)`、`weightDeltaTone` / `weightToneClass` 统一 `Overview` / `BodyData` / `TransformationDialog`）
- `P1-2` · 修复计划与动作替换核心断点（`SORENESS_GROUP` 覆盖 3 天推拉腿与 2 天全身分化、`SPARE_POOL` + `excludeNames` 消除换动作与当日重复、`WeeklyPlan` 聚焦日卡片允许折叠 + `confirmSource` 隔离 + `week - 1` 反馈计算换动作组数 + `ExerciseLogDialog` key + `rescheduleToday` 展开目标日、`copyWeekPlanFromProfile` 按 `startDate + 7d` 顺延）
- `P1-3` · 调整新手「先看计划」预览层级与周末新用户着陆体验（主按钮改为「继续完善偏好」并明示默认画像、`>4` 个训练日展示余数说明、`TodayHero` 周末跨周软着陆文案、第 1 周零打卡周日暂不弹出紧迫催交反馈横幅）

### 变更文件清单
- 新增：`app/src/test/p1Batch2.test.tsx`
- 修改业务/工具：`app/src/lib/weekCompare.ts`、`app/src/lib/transformation.ts`、`app/src/lib/store.ts`、`app/src/lib/planEngine.ts`、`app/src/sections/WeeklyPlan.tsx`、`app/src/sections/Overview.tsx`、`app/src/sections/BodyData.tsx`、`app/src/components/TransformationDialog.tsx`、`app/src/components/TodayHero.tsx`、`app/src/pages/Onboarding.tsx`
- 修改测试与文档：`app/src/test/demos.coverage.test.ts`、`README.md`、`TODO.md`、`docs/ai-review/08-implementation-log.md`

### 验证结果
| 检查项 | 命令 | 结果 |
|---|---|---|
| ESLint | `cd app && npm run lint` | ✅ 0 error |
| 单元测试 | `cd app && npm run test` | ✅ **36 个文件 / 433 个用例全绿**（+12 个 Batch 2 回归测试，含 `demos.coverage.test.ts` 覆盖 `SPARE_POOL`） |
| 类型检查与构建 | `cd app && npm run build` | ✅ `tsc -b && vite build` 通过 |
| E2E 冒烟（连跑 3 次） | `cd app && npm run test:e2e` × 3 | ✅ 3 轮均为 **4 / 4 通过**（8.6s / 9.0s / 8.6s） |
| E2E 弱网/离线 | `cd app && npm run test:offline` | ✅ **3 / 3 通过**（25.0s） |
| 实机交互截图复验 | Playwright 快速预览 + 聚焦折叠 + 换动作去重（390 浅色 / 1440 深色） | ✅ `先看计划` 主按钮为「继续完善偏好」并标注默认画像、聚焦日卡片可收起、换动作 3 个候选与当日零重叠，`console.error` / `pageerror` 为 0；留档 `after-batch2-onboarding-quick-preview-390-light.png`、`after-batch2-plan-swap-390-light.png`、`after-batch2-plan-swap-1440-dark.png` |
| 约束检查 | `AGENTS.md` 硬约束 | ✅ 未新增任何 `localStorage` key、`fitupLocalKeys()` 保持完整、`loadError` 下绝不自动 upsert、README 四处单测口径同步至 433 |

---

## 批次 3：P1 UI/UX 修复与多端视觉重验（2026-12-12）

### 纳入任务
- `P1-4` · 修复 Tailwind v3.4 失效类（`aria-[invalid=true]:`、`outline-none`、`has-[:focus]:`、`h-[18px] w-[18px]`、`bg-emerald-400/[0.08]`、`[gap:calc(...)]`）、`Auth` OTP 6 格左边框、`Onboarding` 器械焦点环及 `BodyData` 日历同日双圆点 `::before`/`::after` 分离
- `P1-5` · 修复 `390px` `Nutrition` 表格溢出（`356 = 356`）、`Home` 弹层顶栏 `DialogHeader` 避让关闭按钮、`BodyData` 手机紧凑历史卡片 + 响应式表单、`WeeklyPlan` `items-start` 消除 `768/1440px` 折叠拉伸（`66px`）与 `2.75rem` 末列、`Feedback` 单栏及 `Overview` 防断词
- `P1-6` · 提升浅色 `--primary` / `--destructive`、深浅色危险区文本、`TodayHero`（`teal-800`）及双横幅对比度至 WCAG AA；`RestTimer` 改 `z-40` + 安全区 + `min-h-9`/`h-10 w-10` 热区；`<main>` 加 `pb-24`；计划/示范/顺延高频热区扩至 `40px`；`SettingsDialog` 邮箱改非选中文本块

### 变更文件清单
- 新增：`app/src/test/p1Batch3.test.tsx`
- 修改样式与 UI 原语：`app/src/index.css`、`app/src/components/ui/{input,textarea,dialog,input-otp,toggle-group,calendar,checkbox,radio-group,button,badge,slider,toggle,select,dropdown-menu}.tsx`
- 修改页面与业务组件：`app/src/pages/{Auth,Onboarding,Home}.tsx`、`app/src/components/{AppSplash,TodayHero,RestTimer,ExerciseDemoButton,SettingsDialog}.tsx`、`app/src/sections/{Nutrition,BodyData,Overview,Feedback,WeeklyPlan}.tsx`
- 修改文档与视觉产物：`README.md`、`TODO.md`、`docs/ai-review/08-implementation-log.md`、Playwright 留档截图（`docs/e2e-screenshots/` 与 `docs/ai-review/screenshots/after-batch3-*.png`）

### 验证结果
| 检查项 | 命令 | 结果 |
|---|---|---|
| ESLint | `cd app && npm run lint` | ✅ 0 error |
| 单元测试 | `cd app && npm run test` | ✅ **37 个文件 / 444 个用例全绿**（+11 个 Batch 3 UI/UX 回归测试） |
| 类型检查与构建 | `cd app && npm run build` | ✅ `tsc -b && vite build` 通过，已检索 `dist/assets/index-*.css` 验证 `aria-invalid=true` 与双圆点规则编出 |
| E2E 冒烟（连跑 3 次） | `cd app && npm run test:e2e` × 3 | ✅ 3 轮均为 **4 / 4 通过**（9.1s / 9.0s / 8.7s） |
| E2E 弱网/离线 | `cd app && npm run test:offline` | ✅ **3 / 3 通过**（25.3s） |
| E2E 视觉基线 | `cd app && npm run test:visual` | ✅ **4 / 4 通过**（53.2s，含刷新 `docs/e2e-screenshots/` 390/1440 深浅色留档） |
| 实机交互截图复验 | Playwright 390 / 768 / 1440 深浅色巡检 | ✅ 非法邮箱红框 `rgb(186, 44, 44)`、OTP 6 格 `1px` 左边框、390px 营养弹层 `scrollWidth=356` 与数据页零溢出、日历同日双圆点命中、768px 折叠卡片高 `66px`、RestTimer `zIndex=40`，`console.error` / `pageerror` 为 0；留档 `after-batch3-*.png`（8 张） |
| 约束检查 | `AGENTS.md` 硬约束 | ✅ 未新增任何 `localStorage` key、`fitupLocalKeys()` 保持完整、`loadError` 下绝不自动 upsert、README 四处单测口径同步至 444 |

---

## 批次 4：P1 打包性能与 QA 门禁补全（2026-12-12）

### 纳入任务
- `P1-7` · 修复 `vite.config.ts` 对象式 `manualChunks` 漏拆 `react-dom` 导致 521KB 主包的问题，改为函数式 `manualChunks`（保留 `recharts` 随 `BodyData` 懒加载），并在 `App.tsx`、`Home.tsx`、`Overview.tsx`、`celebrate.ts` 接入 `React.lazy` 与动态导入
- `P1-8` · 为 `mock-supabase.mjs` 补齐 `DELETE` 故障注入、`/storage/v1/` 可控端点与 Auth/RLS 故障开关；`offline-write.spec.ts` 补 `afterEach` 复位与 `cache !== null` 断言；`.github/workflows/ci.yml` 增加 `test:types`、`e2e` 对 `main` 发布阻断、`@smoke × 3` 与失败 artifact 上传
- `P1-9` · 新增 `tsconfig.test.json` 与 `test:types` 脚本；补齐 6 个核心模块单测（`onboarding` / `auth` / `errorBoundary` / `transformationDialog` / `syncLoad` / `home`）及 `core-flows.spec.ts` E2E 用例（768px 平板、动作替换、负重记组、体重增删、重定制、退出登录、503 重试）

### 变更文件清单
- 新增：`app/tsconfig.test.json`、`app/src/test/{onboarding,auth,errorBoundary,transformationDialog,home}.test.tsx`、`app/src/test/syncLoad.test.ts`、`app/e2e/core-flows.spec.ts`
- 修改构建与源码：`app/vite.config.ts`、`app/src/App.tsx`、`app/src/pages/Home.tsx`、`app/src/sections/Overview.tsx`、`app/src/lib/celebrate.ts`
- 修改测试/Mock/CI/文档：`app/package.json`、`app/e2e/mock-supabase.mjs`、`app/e2e/offline-write.spec.ts`、`.github/workflows/ci.yml`、`app/src/test/{setup.ts,p1Batch3.test.tsx,restTimer.test.tsx,turnstile.test.tsx}`、`README.md`、`TODO.md`、`docs/ai-review/08-implementation-log.md`、`docs/e2e-screenshots/`（`test:visual` 刷新留档）

### 验证结果
| 检查项 | 命令 | 结果 |
|---|---|---|
| ESLint | `cd app && npm run lint` | ✅ 0 error |
| 测试 TS 检查 | `cd app && npm run test:types` | ✅ `tsc -p tsconfig.test.json --noEmit` 0 error |
| 单元测试 | `cd app && npm run test` | ✅ **43 个文件 / 461 个用例全绿**（+17 个核心模块测试，含清理 `input-otp` 异步定时器竞态） |
| 类型与生产构建 | `cd app && npm run build` | ✅ `tsc -b && vite build` 通过；`index` 从 `521.10 kB` 降至 **`77.17 kB`（gzip `24.90 kB`）**、`react` `230.23 kB`、`supabase` `211.93 kB`，无 `>500 kB` 警告，`dist/index.html` 仅预加载 `react`/`supabase`（无 `recharts`） |
| E2E 冒烟（连跑 3 次） | `cd app && npm run test:e2e` × 3 | ✅ 3 轮均为 **6 / 6 通过**（25.2s / 25.0s / 25.5s） |
| E2E 弱网/离线 | `cd app && npm run test:offline` | ✅ **4 / 4 通过**（40.3s） |
| E2E 视觉基线 | `cd app && npm run test:visual` | ✅ **4 / 4 通过**（59.3s） |
| 约束检查 | `AGENTS.md` 硬约束 | ✅ 未新增任何 `localStorage` key、`fitupLocalKeys()` 保持完整、`loadError` 下绝不自动 upsert、README 四处单测口径同步至 461 |
