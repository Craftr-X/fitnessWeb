# 计划页改为看和调（任务 3）

- **级别**：L（视觉）。不动数据层。
- **分支**：`feat/plan-overview`（待方案确认后从最新 `main` 切出）
- **前置**：任务 1（`#/train/:dayIdx`、`TrainSession.tsx`、`lib/workout.ts`，PR [#77](https://github.com/Craftr-X/fitnessWeb/pull/77)）与任务 2（今日页重排与跨页进行中条，PR [#78](https://github.com/Craftr-X/fitnessWeb/pull/78)）均已合入 `main`。
- **状态**：已实现并合入 `main`（PR [#79](https://github.com/Craftr-X/fitnessWeb/pull/79)，2026-12-24 合并）。验收：本地 `@smoke` 8/8、`@offline` 5/5 全绿，12 张截图留档 `docs/e2e-screenshots/2026-12-23-plan/`；README / TODO 单测口径已在任务 5 收尾时同步为 655 例 / 51 文件。

---

## 1. 目标

将「计划」Tab 从“横幅占首屏 + 日卡内嵌记组”改为“**一屏看完 7 天、点一天看详情、补打卡与调动作**”，训练与逐组记录统一收口进入 `#/train/:dayIdx` 训练页。

解决当前痛点：
- 顶部橙色周日横幅与蓝紫渐变横幅占掉移动端首屏；
- 计划页保留旧的 `ExerciseLogDialog`、行内记组按钮与休息计时按钮，与新训练页入口割裂且重复；
- 1440px 桌面端为双列折叠网格，无法像左列表右详情那样清晰浏览整周与单日内容。

---

## 2. 旧 ExerciseLogDialog 能力与训练页对照表

在删除 `ExerciseLogDialog` 与计划页记组/计时按钮前，逐项核对旧弹窗能力在 `TrainSession.tsx` + `lib/workout.ts` 的覆盖情况与测试缺口：

| 能力项 | 旧 `ExerciseLogDialog`（`WeeklyPlan.tsx`） | 新训练页（`TrainSession.tsx` + `workout.ts`） | 覆盖与缺口判定 |
|---|---|---|---|
| **三种负荷类型** | 负重填重量+次数；自重只填次数；时间类只填秒数；纯时长无入口 | `kind='sets'` 按 `loadType` 渲染对应输入；热身/拉伸为 `kind='single'` 单击完成 | **已覆盖**（`workout.test.ts` + `trainSession.test.tsx` L317–346） |
| **预填规则** | 今天有记录回显今天；否则按组序号取 `lastRec`，无历史默认 `0` | `prefillSet`：今天上一组 > 上次同序号组（无则最后一组）> 空（placeholder `0`） | **已覆盖**（`workout.test.ts` L149–183 + `trainSession.test.tsx` L148–191；无历史空框优于预填 0） |
| **校验与小数** | 负重校验重+次>0，自重校验次数>0，时间校验秒数>0；支持小数文本草稿 | `validateSet` 在新增组与编辑保存均做同口径校验；`draft`/`editing` 字符串支持小数 | **已覆盖**（`workout.test.ts` L185–209 + `trainSession.test.tsx` L317–346、L762–814） |
| **少做一组** | 末尾连续空组自动忽略，只保存已填组；中间留空报错 | 逐组即时写入，无中间空组问题；少做可点「不记录，直接完成」「跳过」或「提前结束」 | **已覆盖**（`trainSession.test.tsx` L429–475、L576–595） |
| **加组 / 删组** | 「加一组」复制上一组；垃圾桶删组（至少留 1 行） | 「加一组」：未打卡增加目标组数，已打卡展开加组并预填上一组；删组走 `AlertDialog` 二次确认 | **已覆盖**（`trainSession.test.tsx` L254–313、L541–574、L730–760） |
| **编辑取消丢草稿** | 弹窗内未点完成关闭（X/遮罩/Esc）丢弃草稿 | 逐组即时保存，编辑某组后点「取消」丢弃编辑草稿 | **能力已覆盖，缺单测**：`trainSession.test.tsx` 尚未测编辑后点「取消」保留原值，**需补测** |
| **清除当天记录** | 底部「清除」（两段确认）调用 `removeExerciseLog` 删今天、保留历史 | `removeSetAt` 删到 0 组时移除当天记录并保留历史（每次删组需确认） | **单组删到 0 组已实现；缺组件单测**：`trainSession.test.tsx` 未测「有历史时删到 0 组保留历史并恢复上次提示」；另「多组时是否需一键清除今日全部」列为**待确认决策 1** |
| **迷你趋势** | 负重动作在弹窗内展示 `SetLogMiniTrend`（1 次 / ≥2 次 + PR 徽标） | 折叠区「这个动作的记录」内渲染 `SetLogMiniTrend` | **能力已覆盖，缺单测**：`trainSession.test.tsx` 未测 `setlog-mini-trend`（1 次与 ≥2 次）及 `setlog-pr-badge`，**需补测** |
| **本周纪录带** | 负重：容量/重量/1RM；自重：总次数/单组最多；计时：总时长/单组最长 | 折叠区「这个动作的记录」按三种负荷展示同口径统计 | **能力已覆盖，缺单测**：`trainSession.test.tsx` 未测自重动作统计与记组后统计更新，**需补测** |
| **本周其他天明细（`weekHistory`）** | 弹窗底部「本周记录」列出本周其他天每次的日期、摘要与容量 | 训练页有「上次」摘要、`SetLogMiniTrend` 和本周统计，**无本周多日记录明细列表** | **差异点**：整周多日明细由后续任务 6（数据页训练日历明细）承接；是否维持现状见**待确认决策 2** |
| **新纪录（PR）** | 有历史基线且创新高时 toast「新纪录」；首次练不误报 | `isSessionPr` 在新增与编辑时触发 toast「新纪录」；首次练逐组加重不误报 | **已覆盖**（`workout.test.ts` L302–338 + `trainSession.test.tsx` L383–411、L682–728） |
| **跨周保留** | 第 2 周保存时保留上周记录，两条不同日期记录共存 | `appendSet` 调 `upsertExerciseLog` 跨周保留（上限 30 次） | **纯函数已测，缺组件单测**：`trainSession.test.tsx` 需补第 2 周保存不清空第 1 周记录测试 |
| **旧负重数据剥离** | 自重/时间类忽略历史 `weightKg` 并在保存时置 `null` | `forLoadType` 在预填、追加、修改与展示均剥离 `weightKg` | **已覆盖**（`workout.test.ts` + `trainSession.test.tsx` L634–680） |

> **开工顺序铁律**：先在 `trainSession.test.tsx` 补齐上表标出的全部训练页测试缺口（以及按待确认决策补齐任何缺失能力）并跑绿后，才允许删除 `WeeklyPlan.tsx` 中的 `ExerciseLogDialog` 与旧记组/计时按钮。

---

## 3. 改动点

### 3.1 顶部概览与调整说明（`app/src/sections/WeeklyPlan.tsx`）

1. **顶部一行**：显示 `第 {weekPlan.week} 周`、起止日期（由 `weekPlan.startDate` 至 `+6` 天，使用 `parseLocalDate` / `formatLocalDate` 安全格式化）与完成度（`完成度 {weekPct}%（{weekProgress.done}/{weekProgress.total}）`）。
2. **下面一行调整说明**：
   - 使用 `bg-card` + 边框卡片，**删除蓝紫渐变横幅**与橙色渐变横幅。
   - 默认单行展示（`truncate`）：有 `planDiff && planDiff.changes.length > 0` 时展示 `summarizePlanDiff(planDiff)` + `（依据第 N 周反馈）`；否则展示 `weekPlan.adjustmentNote`。
   - 提供展开/收起切换按钮：展开后展示完整调整说明正文，以及现有 `planDiff.changes` 明细列表（保留最多展示 8 条 + 溢出提示）。

### 3.2 响应式周列表与日详情（`app/src/sections/WeeklyPlan.tsx`）

1. **「下周计划」区位置规则**：
   - **平时**（`!showSundayReminder`）：位于 7 天列表下方。
   - **周日**（`showSundayReminder === true`）：沿用现有触发条件（`day === 0 && weekPlan.startDate === currentMonday() && (weekPlan.week > 1 || weekProgress.done > 0)`），将「下周计划」区移到 7 天列表上方，同时提供「去填反馈」入口（调用 `onGoFeedback`）。
   - **内容与二次确认**：
     - 收纳「沿用本周计划」（`copyLast`，4 秒超时二次确认）、「完成本周，生成下周计划」/「生成下周计划」（`nextWeek`，`sunday` / `advance` / `early` 确认状态隔离与 4 秒超时不变）。
     - 完成度 `< 50%` 时显示「提前进入下周」，并固定写明「**本周剩余的课会被替换**」。
     - 按钮默认态不使用实心主色（用 `variant="outline"` / `variant="secondary"`），确保每屏主按钮规范。
2. **390（`< lg`）：单列折叠行，默认全折叠**：
   - 默认 `expandedDay` 为空（`null`），7 天为单列紧凑行，确保 390×844 首屏能完整看到周一到周日。
   - 若从今日页 7 天状态条带 `focusToken` / `focusDayIdx` 进入，则默认展开 `focusDayIdx` 并滚动到 `#fitup-day-${focusDi}`；用户点行头部仍可收起（保留 `collapsedFocus` 逻辑）。
   - 折叠行显示：训练类型图标与标签（`力量训练` / `运动` / `主动恢复` / `休息`）、周几、`今天` 标记、`focus`、完成状态徽章（`✓ 完成` / `done/total` / `已顺延`）、折叠箭头，触控高度 `≥ 44px`（`min-h-11`）。
3. **1440（`>= lg`）：左 5/12 列表 + 右 7/12 详情**：
   - 使用 `lg:grid lg:grid-cols-12 lg:items-start lg:gap-6`：左侧 `lg:col-span-5` 展示 7 天列表（行内折叠体 `lg:hidden` 不显示），右侧 `hidden lg:block lg:col-span-7` 常驻展示选中日的详情卡片。
   - 1440 默认选中日：`defaultExpandedDayIndices(weekPlan.days, todayIdx).at(-1) ?? 0`（训练日选今天，休息日选下一次训练日）；带 `focusToken` 进来时选中 `focusDayIdx`；顺延今日训练成功后同步切换选中日与展开日到 `result.targetIdx`。
4. **日详情内容（390 展开体与 1440 右侧共用 `DayDetail` 渲染块）**：
   - 头部：训练类型图标与文字、周几、`今天`标记、`focus`、完成数徽章；不使用彩色渐变头或彩色 ring。
   - 操作按钮：
     - 训练日（`day.type !== 'rest' && day.exercises.length > 0`）：提供唯一的实心主色按钮「**进入训练**」（`variant="default"`，调用 `onStartTrain?.(di)` 跳 `#/train/${di}`）。
     - 今天且非休息日且未顺延：保留「**顺延今日训练**」次按钮（`aria-label="顺延今日训练"`），行为与扣减 `activity`、清理两天 `checks` 逻辑不变。
   - 动作项：
     - 保留勾选框 `Checkbox` 用于补打卡（休息日不累加 `activity`、取消勾选删除 key 等既有规则不变）。
     - 保留动作名、组次 `ex.sets`、`ex.note`、`ExerciseDemoButton`。
     - 保留「换一个动作」按钮（`aria-label="为{ex.name}更换动作"`）与 `ReplaceExerciseDialog`。
     - 若动作有目标组数（`parseSetTarget(ex.sets)` 有值）：
       - 有当天记录 → 只读文字展示 `本次：{summarizeSets(todayRec.sets, loadType)}`；
       - 无当天记录但有上次记录 → 只读文字展示 `上次：{summarizeSets(lastRec.sets, loadType)}`；
       - 无记录 → 不展示记录按钮。
   - 底部保留 `day.tip`。

### 3.3 清理移除项（`WeeklyPlan.tsx` 与 `Home.tsx`）

1. 删除 `WeeklyPlan.tsx` 内的 `ExerciseLogDialog`、`StatItem`、`totalVolume`、`logDateLabel`、`loggerPos`、每个动作下的记录按钮与组间休息计时（`Timer`）按钮，以及不再使用的 imports。
2. `WeeklyPlan.tsx` `Props` 移除 `onRestStart`，新增可选 `onStartTrain?: (dayIdx: number) => void`。
3. `Home.tsx`：向 `<WeeklyPlan>` 传入 `onStartTrain={(di) => void navigate(\`/train/\${di}\`)}`，并移除无用的 `onRestStart` prop（`RestTimer` 保留在 `Home.tsx` 供 `TrainSession` 使用）。

### 3.4 UI 与视觉规范

- **每屏一个实心主色按钮**：390 仅展开的训练日详情显示「进入训练」主按钮（单开折叠模式下最多 1 个）；1440 仅右侧选中训练日显示「进入训练」主按钮。
- **绿色只表示完成**：移除 `DAY_STYLE.sport` 的绿色（改用中性/天蓝图标样式），仅 `allDone` 与 `checked` 使用 `emerald` 绿色。
- **无渐变、字号与触控达标**：全部卡片使用 `bg-card` + 边框；正文/辅助字不小于 `12px`（无 `text-[10px]` / `text-[11px]`、无二次降透明度）；交互按钮高度 `≥ 40px`；`390 / 768 / 1440` 无横向滚动。

---

## 4. 边界（明确不做）

- 不做加 / 删动作、改组数、改次数区间、任意挪动训练日（留给任务 4）。
- 不做负重建议（留给任务 5）、数据页训练结果（留给任务 6）、固定每周训练日（留给任务 7）。
- 不改 `planEngine.ts` 规则、不改 `Feedback.tsx` 表单、不改 `BodyData.tsx` 数据页。
- 不新增依赖或 `localStorage` key，不破坏 `fitupLocalKeys()` 的删除权。
- 不碰数据层：`CloudState` / `useCloudStorage`（`app/src/lib/store.ts`）、`sync.ts`、`app/supabase/schema.sql`、RLS。
- 除删除 `ExerciseLogDialog` 与按本方案重构页面结构外，不借机把 `WeeklyPlan.tsx` 拆分成额外文件堆砌（保留已有内聚结构，可新增 `DayDetail` 局部渲染函数）。

---

## 5. 需要改写 / 迁移的旧断言清单

### 5.1 单元测试（`app/src/test/`）

| 文件 | 原用例 / 断言 | 冲突原因 | 改写 / 迁移方式 |
|---|---|---|---|
| `trainSession.test.tsx` | 缺口补测 | 原先部分由 `weeklyPlan.setlog.test.tsx` 覆盖的断言在训练页单测中缺失 | **新增补测**：① 迷你趋势（1 次与 ≥2 次 + `setlog-pr-badge`）；② 自重动作「这个动作的记录」显示本周总次数/单组最多及保存后统计更新；③ 跨周（第 2 周保存不清空第 1 周记录）；④ 编辑某组修改后点「取消」丢弃草稿；⑤ 有历史时删到 0 组移除今日记录、保留历史并恢复「上次」提示 |
| `weeklyPlan.setlog.test.tsx` | 全部 `ExerciseLogDialog` 弹窗交互断言（L114–549） | 计划页已删除弹窗、记录入口按钮和计时按钮 | 删除旧弹窗测试；改写为计划页**只读摘要与入口**测试：验证无「记录重量/次数/时长」与计时按钮、无 `dialog`；保留「本次：…」「上次：…」只读展示与自重/计时忽略旧 `weightKg` 的摘要验证；验证训练日点击「进入训练」触发 `onStartTrain(di)` |
| `p1Batch2.test.tsx` | `WeeklyPlan 勾选休息日项目时不累加训练日历 activity`（L61–94） | 若 390/1440 DOM 同时存在或行结构变化，`closest('div')!.parentElement!` 可能失效 | 改用 `#day-body-${restIdx}` 内定位 checkbox 验证勾选不累加 `activity` |
| `p1Batch2.test.tsx` | `首页 CTA 聚焦某日后仍允许点击折叠该日卡片`（L190–216） | 行头部选择器与 `aria-expanded` 对应 `#fitup-day-${di}` | 明确锁定 `#fitup-day-${di} button[aria-controls="day-body-${di}"]` 验证 `aria-expanded` 由 `true` 切为 `false` |
| `p1Batch2.test.tsx` | `多个生成下周按钮互不串扰确认状态`（L218–267） | 橙色/蓝紫两横幅合并为单个「下周计划」区 | 按确认后的周日/平时按钮组合更新（测同区内「生成下周计划」/「提前进入下周」或「沿用本周计划」互不串扰，以及换动作弹窗按 `week-1` 反馈算组数） |
| `p1Batch3.test.tsx` | `WeeklyPlan 日卡网格含 items-start`（L117–135） | `.md:grid-cols-2` 改为 1440 `lg:grid-cols-12 items-start` | 改为断言主分栏容器含 `lg:grid-cols-12` 与 `items-start` 且左 `lg:col-span-5`、右 `lg:col-span-7` |
| `p2Batch5.test.tsx` | `WeeklyPlan 取消勾选时移除 checks 键`（L266–307） | 同日动作在折叠体与桌面详情同时存在时 `getByText` 匹配多元素 | 限定 `within(document.getElementById('day-body-0')!)` 定位周一第 1 项 checkbox |
| `weeklyPlan.swap.test.tsx` | `SwapHarness` 未展开周一且 `rowFor` 依赖旧 DOM；`顺延今日训练`（L41–156） | 390 默认全折叠；顺延按钮移入日详情 | `SwapHarness` 传入 `focusToken={1} focusDayIdx={0}`（或点击周一展开），用 `#day-body-0` 作用域定位；验证换动作、打卡清空保留及顺延扣减 `activity` |
| `home.test.tsx` | `点 7 天状态条切到 #/plan 并展开对应日卡`（L421–428） | `findByText(/本周进度/)` 依赖旧蓝紫横幅文案 | 更新等待锚点（若顶部一行写「完成度」，改为 `findByText(/完成度/)`），保留 `#fitup-day-2 button[aria-controls="day-body-2"]` 与 `#day-body-2` 断言 |

### 5.2 E2E 用例（`app/e2e/`）

| 文件 | 原步骤 / 断言 | 改写方式 |
|---|---|---|
| `plan-checkin.spec.ts`（`@smoke`） | 进「计划」Tab → 点「记录…」弹窗 → 填完看 `本次：`、checkbox 与 `timer` | 进「计划」Tab → 展开周一（或从「今日」点「开始训练」）点「进入训练」进 `#/train/0` → 完成热身 + 在首个记组动作完成全部 3 组（第 1 组后断言 `timer` 可见）→ 返回 `#/plan` 展开周一，断言该动作已勾选（checkbox checked）且显示只读 `本次：` 摘要 |
| `core-flows.spec.ts`（`@smoke`） | 768px 下在「计划」Tab 点「记录重量」弹窗记组，再点「更换动作」 | 768px 下在「计划」Tab 展开周一点「进入训练」进 `#/train/0` 完成 1 组 `15 kg × 10 次` 后退出回到 `#/plan`（展开周一验证 `本次：.*15` 可见），再继续执行原有的 `#day-body-0`「更换动作」零重叠断言、数据页体重增删与退出登录 |
| `offline-write.spec.ts`（`@offline`） | `logFirstSet` 在「计划」Tab 开旧弹窗记组，刷新后仍在「计划」Tab 看 `本次：` | `logFirstSet` 改为走 `#/train/0`：完成第 1 项热身（写入 `checks` + `activity`）并在第 2 项记 1 组（写入 `setLogs`），然后回到 `#/plan`（展开周一确认 `本次：` 可见），再校验 `before.cache`（`setLogs`/`checks`/`activity` 三域非空）、`dirty === '1'`、`cloudRows === 0`、刷新后三域仍在与恢复网络重推上云、删号不重放 |
| `visual-offline.spec.ts`（`@visual`） | L33–45 在「计划」Tab 点「记录…」弹窗以制造 1 条离线改动 | 改为在 `#/train/0` 完成第 1 项（或展开周一勾选 1 项）后回到 `#/plan` 展示「本机有 1 项改动尚未同步到云端」横幅并截图 |

> 注：经排查，`visual.spec.ts`、`visual-ui-polish.spec.ts`、`visual-auth-copy.spec.ts`、`visual-t9-chart.spec.ts`、`visual-today-focus.spec.ts`、`visual-train-session.spec.ts` 均不依赖 `ExerciseLogDialog` 或计划页旧卡片 DOM。

---

## 6. 验收标准与验证步骤

### 6.1 功能与交互验收标准

1. **390 首屏总览**：390×844 下进入 `#/plan`，默认全部折叠，周一到周日 7 天行完整落在首屏视口内（`bottom <= 844`），无横向滚动。
2. **展开 / 详情与补打卡**：
   - 390 点任一天可展开看动作列表并手动补打卡，再次点击可收起；从今日页 7 天条带 `focusDayIdx` 进入时自动展开并滚到该日，仍可收起。
   - 1440 为左 `5/12` 列表 + 右 `7/12` 详情；默认选中 `defaultExpandedDayIndices` 最后一项，有 `focusDayIdx` 时选中它，点击左列表切换右详情。
3. **进入训练与顺延**：任一训练日可点「进入训练」跳转 `#/train/:dayIdx`；今天训练日可「顺延今日训练」并正确清理两天 `checks` 与扣减 `activity`。
4. **只读记录摘要与清理旧弹窗**：已记录动作只读显示「本次：…」或「上次：…」，全页无「记录重量/次数/时长」按钮、无休息计时按钮、无 `ExerciseLogDialog`。
5. **下周计划与周日态**：沿用本周、生成下周、提前进入下周（明确写明「本周剩余的课会被替换」）均保留二次确认与 4 秒超时；周日满足显示条件时「下周计划」区移到列表上方并提供「去填反馈」，无橙色/蓝紫渐变横幅。
6. **旧弹窗能力迁移**：`ExerciseLogDialog` 全部能力在训练页均有实现与单测覆盖。
7. **视觉与无障碍**：390 / 768 / 1440 均无横向滚动；每屏最多 1 个实心主色按钮；绿色仅用于完成态；深浅色使用主题变量，文字 `>= 12px`，触控高度 `>= 40px`。

### 6.2 验证步骤

1. **补齐训练页缺口与红灯测试（`test:` 提交排在 `feat:` 之前）**：
   - 在 `trainSession.test.tsx` 补齐 §2 对照表中的测试缺口；
   - 为计划页新结构、只读摘要、390 默认全折叠、1440 默认选中、周日「下周计划」上移、「本周剩余的课会被替换」文案、顶部行与说明展开写失败测试。
2. **实现与测试迁移（`feat:` / `test:`）**：
   - 改造 `WeeklyPlan.tsx` 与 `Home.tsx`，更新受影响的单测、E2E 与 `visual-offline.spec.ts`。
3. **新增视觉验收用例（`@visual`）**：
   - 新增 `app/e2e/visual-plan-overview.spec.ts`，覆盖 **普通日、周日、展开训练日** 三态 × `390 / 1440` × `深色 / 浅色`（共 12 张截图），留档 `docs/e2e-screenshots/2026-12-23-plan/`；
   - 用 `getBoundingClientRect()` 验证：390 普通日周一至周日 7 天行均 `bottom <= 844`；390 展开训练日与 1440 均最多 1 个实心主色按钮（`[data-variant="default"]`）；390 / 768 / 1440 均无横向滚动。
4. **本地门禁与产物清理（`app/` 目录执行）**：
   - `npm run lint`（0 error）
   - `npm run test:types`（0 error）
   - `npm run test`（全量通过）
   - `npm run build`（通过）
   - `npm run test:e2e`（`@smoke` 全绿，推送前确认）
   - `npm run test:offline`（`@offline` 全绿）
   - `npm run test:visual`（跑完后核对 `git status`，`git checkout` 还原无关既有截图，仅留本任务截图与受更新的 `visual-offline` 如涉及改动）

---

## 7. 分工规划（L 级流程）

| 阶段 | 执行者 | 职责 |
|---|---|---|
| 研发实现 | Flash 档研发子代理 | 补齐训练页测试缺口、先提交红灯测试（`test:`）、改造 `WeeklyPlan.tsx` / `Home.tsx`（`feat:`）、迁移单测与 E2E、新增 `@visual` 并跑通本地门禁 |
| 独立测试 | 独立测试子代理（未参与实现） | 补测边界用例、关键逻辑变异验证、全量执行单测与 Playwright（`@smoke × 3` / `@offline` / `@visual`）及几何断言复核 |
| 独立审阅 | 审阅子代理（高档模型，未参与实现） | 仅读本方案与 `git diff main...feat/plan-overview`，按 `AGENTS.md` §3 Standards + Spec 双轴审阅，P0/P1 清零 |
| 合并 | 用户 | CI 全绿 + 审阅通过后由用户合并 |

---

## 8. 已确认决策（2026-12-23 用户确认）

1. **不在训练页补充「一键清除今天全部组」**：保持现有逐组二次确认删除（删到 0 组自动移除今日记录并保留历史），仅在 `trainSession.test.tsx` 补齐「有历史时删到 0 组保留历史并恢复上次提示」单测。
2. **不在训练页补充「本周记录明细列表（`weekHistory`）」**：保留现有「上次 + 迷你趋势 + 本周统计」，整周逐日明细留给任务 6。
3. **390 折叠采用单开手风琴**：默认全部折叠（`expandedDay = null`），每次最多展开一天，严格满足「每屏最多 1 个实心主色按钮（进入训练）」。
4. **周日「下周计划」区按钮收敛**：合并旧橙/蓝两横幅为单个「下周计划」区——周日态移至列表上方，展示「去填反馈」+「生成下周计划」（`>= 50%` 时保留「沿用本周计划」，`< 50%` 时写明「本周剩余的课会被替换」）；非周日态位于列表下方，`>= 50%` 展示「沿用本周计划」+「完成本周，生成下周计划」，`< 50%` 展示「提前进入下周」并写明「本周剩余的课会被替换」。
5. **截图目录命名**：使用 `docs/e2e-screenshots/2026-12-23-plan/`。
