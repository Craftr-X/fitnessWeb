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
