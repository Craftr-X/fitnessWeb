# 数据页看得到训练结果（任务 6）

- **级别**：L（视觉）。不动数据层。
- **分支**：`feat/data-training-results`（从最新 `main` `2e17ff2` 切出）
- **前置**：任务 2（「本周 vs 上周」`WeekCompareCard` 迁入数据页顶部，PR [#78](https://github.com/Craftr-X/fitnessWeb/pull/78)）及任务 1–5（PR [#77](https://github.com/Craftr-X/fitnessWeb/pull/77)–[#81](https://github.com/Craftr-X/fitnessWeb/pull/81)）均已合入 `main`。
- **状态**：已合入 `main`（PR [#82](https://github.com/Craftr-X/fitnessWeb/pull/82)，`56e75d4`，2026-12-26）；独立测试与独立双轴审阅完成，P0 / P1 清零。

---

## 1. 目标

让用户在「数据」页一眼看到哪些负重动作变重了，并能在训练日历上点选任一天查看当天练了什么、每组多少重量和次数。

解决当前痛点：
- 训练日历只标出「哪天练过」，点进去没有任何明细，历史打卡只有完成项数时也无展示；
- 动作级重量记录（`setLogs`）只能在训练页内查看单个动作，在「数据」页看不到近期力量增长概览；
- 数据页目前全单栏竖排，桌面端未区分训练结果与身体数据两栏。

---

## 2. 改动点

### 2.1 纯函数模块（新建 `app/src/lib/trainingHistory.ts`）

所有纯函数均不修改入参，复用 `sessionMaxWeight`（`lib/setLogTrend.ts`）与 `POOL` / `SPARE_POOL` / `INJURY_SUBSTITUTES`（`lib/planEngine.ts`）：

1. **`isTimedExercise(name: string): boolean`**
   - 遍历 `POOL`、`SPARE_POOL`、`INJURY_SUBSTITUTES` 中的动作条目，匹配 `ex.name === name` 且 `Boolean(ex.timed)`（或 `ex.loadType === 'timed'`）；未命中任何动作池的未知动作按非计时（`false`，单位为「次」）处理。
2. **`dayTrainingDetail(setLogs: ExerciseLogMap, activity: ActivityMap, date: string)`**
   - 从 `setLogs` 找出 `date` 当天所有含有效组（`sets.length > 0`）的动作记录，附带 `timed: isTimedExercise(name)`，并按动作名称稳定升序排序（`localeCompare(b.name, 'zh-CN')`）。
   - 返回 `{ date, exercises, activityCount }`，其中 `activityCount = Math.max(0, activity[date] ?? 0)`。
3. **`strengthChanges(setLogs: ExerciseLogMap, maxItems = 5)`**
   - 对每个动作的历史记录，筛选含有有效重量（`sessionMaxWeight(rec.sets) !== null`）的场次，按 `date` 升序排列（不依赖输入顺序，兼容旧数据与含空重量的记录）。
   - 至少有 **2** 次有效重量记录才纳入统计：取现存最早一次最大重量 `startWeight` 与最近一次最大重量 `latestWeight`，计算 `delta = Math.round((latestWeight - startWeight) * 100) / 100` 与 `latestDate`。
   - 排序：按 `latestDate` 倒序；`latestDate` 相同时按 `name` 稳定升序（`localeCompare(b.name, 'zh-CN')`），最多返回 `maxItems`（默认 5）项。
4. **`defaultSelectedTrainingDate(setLogs: ExerciseLogMap, activity: ActivityMap, today: string): string`**
   - 收集所有 `(activity[d] ?? 0) > 0` 的日期与 `setLogs` 中 `sets.length > 0` 的日期（不晚于 `today`；若仅有未来日期则仍取最近训练日或回退 `today`——按 `<= today` 取最大日期，若均无则回退 `today`）。
5. **组记录展示格式化辅助（`formatWorkoutSet(set, timed)`）**
   - `weightKg != null && weightKg > 0`：展示 `${weightKg}kg×${reps ?? 0}`（若 `reps == null` 则 `${weightKg}kg`）；
   - 无有效重量（自重 / 计时 / 旧空重量）：`timed` 为 `true` 时展示 `${reps ?? 0} 秒`，否则 `${reps ?? 0} 次`（若 `reps == null` 则跳过或 `—`）。

### 2.2 力量变化卡与日历单日明细（`app/src/sections/BodyData.tsx` + `app/src/pages/Home.tsx`）

1. **`Home.tsx` 传参**
   - 向 `<BodyData>` 传入 `setLogs={setLogs}`。
2. **`BodyData.tsx` 接口兼容**
   - `Props` 新增可选属性 `setLogs?: ExerciseLogMap`（默认 `{}`），保证现有未传 `setLogs` 的独立组件单测继续兼容。
3. **新增「力量变化」卡片**
   - 标题「力量变化」，旁注说明 **「按每个动作最近 30 次记录」**（`text-xs text-muted-foreground`）。
   - 有合格动作时（最多 5 项）：每行展示动作名、`{startWeight} → {latestWeight} kg`、差值（如 `+4 kg` / `-2 kg` / `持平`）与最近日期。**上升用绿色**（`text-emerald-600 dark:text-emerald-400`），**持平或下降用普通文字色**。
   - 无合格动作时展示空态：**「同一动作记满 2 次后显示」**。
4. **`TrainingCalendarCard` 升级为可选单日 + 当天明细**
   - `<Calendar>` 启用 `mode="single"`、`selected` 与 `onSelect`（点击已选日期不取消选中）。
   - 默认选中日期为 `defaultSelectedTrainingDate(setLogs, activity, today)`；初始展示月份对齐默认选中日，**翻月（`onMonthChange`）时不自动改变选中日**。
   - `trained` 修饰符：`(activity[key] ?? 0) > 0` 或当天存在 `setLogs` 记录均标为训练日；保留 `weighIn`（橙点）与 `feedback`（蓝点）及底部本月统计（`trained` 统计同步保持/兼容现有口径）。
   - 日历主题配色确保深浅色下 **选中日（`bg-primary text-primary-foreground`）、训练日、今天** 三者清晰可区分，日期按钮触控区不小于现状（`--cell-size:2.25rem`）。
   - 日历下方展示选中日训练明细：
     - 有组记录：逐动作列出每组（`20kg×10`、`10 次` 或 `45 秒`）；
     - 无组记录但只有打卡（`activityCount > 0`）：显示 **「完成 N 项，没有记录组数」**；
     - 都没有：显示 **「这天没有训练记录」**。

### 2.3 数据页响应式重排（`app/src/sections/BodyData.tsx`）

- 保持外层容器 `max-w-5xl`（`Home.tsx`）。
- 使用两栏 + 底部跨栏栅格（`grid gap-4 lg:grid-cols-12 lg:items-start`）：
  - 左列（`space-y-4 lg:col-span-6`）：**① 本周对比（`WeekCompareCard`）→ ② 力量变化 → ③ 训练日历与当天明细**；
  - 右列（`space-y-4 lg:col-span-6`）：**④ 体重录入 → ⑤ 趋势图**；
  - 底部横跨（`lg:col-span-12`）：**⑥ 体重历史记录**。
- 在 `< lg`（390 / 768）下自然按 ① → ② → ③ → ④ → ⑤ → ⑥ 顺序竖排，无需重排 DOM；在 1440 下左训练、右身体、底部横跨历史。
- 保持今日页「记一笔」跳数据页并聚焦 `#bd-weight` 的全部行为不变。

---

## 3. 边界（明确不做）

- 不新增路由、完整历史列表页、搜索、筛选、逐动作走势图。
- 不支持在数据页修改或删除训练组记录。
- 不修改 `EXERCISE_LOG_CAP`（30 条上限）。
- 不修改体重录入表单字段、范围校验（体重 20–300、体脂 3–60）、趋势图按天聚合与体重删除逻辑。
- 不新增依赖或 `localStorage` key；不破坏 `fitupLocalKeys()` 删除权。
- 不修改 `types/index.ts` 数据结构、`store.ts` 的 `CloudState` / `useCloudStorage`、`sync.ts`、`app/supabase/schema.sql`、RLS。

---

## 4. UI 与无障碍要求

- 卡片统一使用 `bg-card` 加边框，不用渐变；文字不小于 `12px`（满足 `uiPolish.test.tsx` 可读性扫描）。
- 日历日期按钮触控区不小于现状，支持键盘焦点；深浅色下选中日、训练日、今天三者可区分。
- `390` / `768` / `1440` 均无横向滚动。

---

## 5. 验收标准与验证步骤

### 5.1 验收标准

1. **当天明细三态准确**：点训练日显示动作与每组重量/次数/秒数；只有打卡时显示「完成 N 项，没有记录组数」；空白日显示「这天没有训练记录」；翻月不改变选中日。
2. **力量变化准确**：最多 5 项，不足 2 次有效重量记录的不显示；按最近训练日期倒序（同日按名称排序）；注明「按每个动作最近 30 次记录」；空态显示「同一动作记满 2 次后显示」；上升为绿色，持平或下降为普通文字色。
3. **单位与旧数据兼容**：时间类动作（来自 `POOL` / `SPARE_POOL` / `INJURY_SUBSTITUTES` 的 `timed` 标记）显示秒，自重与未知动作显示次；旧记录含空重量时正常跳过或不误算。
4. **体重既有功能无回归**：体重录入、趋势图、近 7 天按目标着色、删除与 `#bd-weight` 自动聚焦均保持可用。
5. **多端布局与无横向溢出**：390 顺序为「本周对比 → 力量变化 → 日历明细 → 体重录入 → 趋势 → 体重历史」；1440 为「左训练、右身体、历史横跨底部」；390 / 768 / 1440 均无横向滚动。

### 5.2 验证步骤

1. **红灯先行（`test:` 提交排在 `feat:` 之前）**：
   - 新建 `app/src/test/trainingHistory.test.ts`：覆盖 `dayTrainingDetail`（同日多动作、排序、仅打卡、空白日、含空组）、`strengthChanges`（少于 2 次、超过 5 项截断、最近日期倒序与同日名称排序、下降与持平、旧记录含空重量）、`isTimedExercise`（三大池 `timed` 动作、自重、未知动作）、`defaultSelectedTrainingDate`。
   - 新建或扩展 `BodyData` 组件测试：点击日期切换明细、三种空态、翻月不改变选中日、力量变化卡片展示与空态、体重增删与聚焦仍可用。
2. **实现（`feat:`）**：
   - 新建 `app/src/lib/trainingHistory.ts`，改造 `app/src/sections/BodyData.tsx` 与 `app/src/pages/Home.tsx`。
3. **E2E 与视觉验收**：
   - 检查现有 `@visual`（尤其 `visual-t9-chart.spec.ts` 等）是否受数据页结构调整影响，必要时适配选择器或截图；更新 `uiPolish.test.tsx` 扫描清单（如新增组件）。
   - 新增 `@visual` 用例（如 `app/e2e/visual-data-training-results.spec.ts`）：覆盖 **有数据** 与 **空数据** 两态 × `390 / 1440` × `深色 / 浅色`（共 8 张截图），存 `docs/e2e-screenshots/2026-12-22-data/`，并校验 `390 / 768 / 1440` 无横向滚动与日历日期按钮触控尺寸。
4. **本地门禁与 L 级独立流程（`app/` 目录执行）**：
   - `npm run lint`（0 error）
   - `npm run test:types`（0 error）
   - `npm run test`（全量通过）
   - `npm run build`（通过）
   - `npm run test:e2e`（`@smoke × 3` 全绿）
   - `npm run test:offline`（`@offline` 全绿）
   - `npm run test:visual`（跑完后核对 `git status`，`git checkout` 还原无关既有截图，只保留本任务新增截图）
   - 由未参与实现的独立测试代理进行边界补测、关键纯函数变异验证与全量端到端验证；
   - 由未参与实现的独立高档审阅代理按 `AGENTS.md` §3 双轴审阅（Standards + Spec），确保 P0 / P1 清零。

---

## 6. 分工规划（L 级流程）

| 阶段 | 执行者 | 内容 |
|---|---|---|
| 研发实现 | 研发子代理（Flash 档） | 先提交红灯测试（`test:`）→ 实现纯函数与数据页（`feat:`）→ 补 `@visual` 与适配测试 → 本地快检与截图生成 |
| 独立测试 | 独立测试子代理 | 补测边界、做核心纯函数变异验证（日期排序 / 5 项上限 / `<2` 次过滤 / `timed` 单位 / 三态明细 / 翻月隔离）、全量跑单测与 Playwright（`@smoke` / `@offline` / `@visual`） |
| 独立审阅 | 审阅子代理（高档模型） | 仅读本方案与 `git diff main...feat/data-training-results`，按 `AGENTS.md` §3 双轴审阅，P0/P1 清零 |
| 合并与收尾 | 用户合并 → PM 按 §6 回填 | CI 全绿 + 审阅通过后由用户合并 |

---

## 7. 验收结果回填（2026-12-26）

- **分支 / PR**：`feat/data-training-results` → PR [#82](https://github.com/Craftr-X/fitnessWeb/pull/82)（已合入 `main`，`56e75d4`）。
- **提交顺序**：
  1. `9165fc0` — `docs: 新增任务 6（数据页看得到训练结果）方案文档`
  2. `9b9cdf6` — `test: 新增训练历史纯函数与数据页训练结果红灯测试`
  3. `9caeee8` — `feat: 数据页增加力量变化、训练日历单日明细与两栏响应式布局`
  4. `fe4eee6` — `test: 新增数据页训练结果与空态 E2E 视觉验收用例`
  5. `0eb738d` — `docs: 留档数据页训练结果 8 张深浅色视觉验收截图`
  6. `312b02d` — `test: 补充训练历史边界单测与数据页训练日历/体重回归用例`（独立测试代理补测）
- **独立测试与变异验证（L 级，独立测试代理）**：
  - 补测 `trainingHistory.test.ts`（9 → 16 例）与 `bodyData.trainingResults.test.tsx`（6 → 10 例），覆盖浮点精度（`14 - 10.2 = 3.8`）、乱序日期、单日多次/单场多组、备用/伤病池计时动作「靠墙静蹲」、`maxItems <= 0`、防御性拷贝、负数/非有限 `activity`、跨月对齐与翻月不改选中日、体重增删与 `focusWeightToken` 聚焦回归。
  - 执行 **13 项单点变异验证**（`< 2` 改 `< 1`、去掉日期排序、去掉浮点舍入、去掉同日名称排序、去掉截断、去掉空重量过滤、`collectTimedNames` 漏掉备用/伤病池、`dayTrainingDetail` 漏拷贝 `sets`、去掉负数防御、`defaultSelectedTrainingDate` 漏掉 `d <= today` 或 `setLogs`、日历点击已选日清空选中、翻月改变选中日），**13/13 全部变红捕获**并已完整还原产品代码。
- **独立审阅裁定（高档审阅代理，Standards + Spec 双轴）**：
  - **P0：0，P1：0，P2：0，P3：3**。
  - 3 项 P3 均由 PM 裁定保留（不修改已验证代码）：① `TrainingCalendarCard` `stats` 内重复 `isTrained` 表达式；② 外层栅格包裹 `<div>` 后局部缩进未整体右移（减小 diff 噪声）；③ `dayTrainingDetail` `records.find(...)` 假设同动作同日仅一条记录（由 `upsertExerciseLog` 保证）。
- **本地门禁实跑（`app/` 目录，全部于最终 `test:` 提交 `312b02d` 之后执行）**：
  - `npm run lint`：通过（0 error）
  - `npm run test:types`：通过（0 error）
  - `npm run test`：**55 个测试文件 / 715 例全部通过**（较基线 689 例净增 +26 例）
  - `npm run build`：通过（`tsc -b && vite build` 成功）
  - `npm run test:e2e`（`@smoke`）：**9/9 通过**
  - `npm run test:offline`（`@offline`）：**5/5 通过**
  - `npx playwright test e2e/visual-data-training-results.spec.ts e2e/visual-t9-chart.spec.ts`：**3/3 通过**（校验 390 / 768 / 1440 无横向溢出、日历按钮触控尺寸及 T9 趋势图兼容）
  - 8 张深浅色截图（`data-populated-*` 与 `data-empty-*` × `390/1440` × `dark/light`）留档 `docs/e2e-screenshots/2026-12-22-data/`，无关既有截图已 `git checkout -- docs/e2e-screenshots/` 还原。
- **偏离项与范围外观察**：
  - 未在真机或真实后端点检，端到端与视觉验证基于本地 Chromium + mock Supabase 后端。
  - 全量 `npm run test:visual`（15 条）中本分支与 T9 用例全过，但 2 条与本任务无关的既有 `@visual` 用例在周六（2026-12-26）存在星期依赖失败（`e2e/visual-plan-overview.spec.ts:118` 与 `e2e/visual-today-focus.spec.ts:166`，因默认 3 天/周计划周六为休息日）；按任务边界不修改范围外文件，已记入 `TODO.md` 可选待办。
