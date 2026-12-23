# 今日页重排（任务 2）

- **级别**：L（视觉）。不动数据层。
- **分支**：`feat/today-focus`
- **前置**：任务 1（`#/train/:dayIdx`、`TrainSession.tsx`、`lib/workout.ts`）已随 PR [#77](https://github.com/Craftr-X/fitnessWeb/pull/77) 合入 `main`（`6bcc401`）。
- **状态**：已完成开发、独立测试、变异验证、独立双轴审阅与全量本地门禁，待用户合并（2026-12-23）。

---

## 1. 目标

用户打开 App 首屏即知道今天该做什么，并在两次点击内直接开始或继续今天这节课；休息日不再催练，提前进入下周后不再显示错误的“今天”或重复填反馈。

解决当前痛点：
- 首屏被渐变英雄卡和身体数据占满，进训练还要找按钮；
- 普通休息日主 CTA 仍在催练，而首周零打卡新用户缺乏直接开练入口；
- 提前生成/应用下周计划（`weekPlan.startDate > today`）后，今日页仍把下周某天当成今天并暴露反馈入口。

---

## 2. 改动点

### 2.1 纯函数判定（`app/src/lib/workout.ts`）

新增纯函数，不修改入参，日期统一由调用方传入或使用本地 `yyyy-MM-dd`（测试用固定系统时间）：

1. **`findNextIncompleteDay(weekPlan: WeekPlan, todayIdx: number, checks: CheckMap)`**
   - 判定标准：`day.type !== 'rest' && day.exercises.length > 0` 且存在未打卡项（`!checks[checkKey(weekPlan.week, di, ei)]`）。
   - 查找顺序：先找 `todayIdx + 1 .. 6`（本周今天之后），再找 `0 .. todayIdx - 1`（本周更早）；都没有则返回 `null`（界面显示「本周的课都练完了」）。
2. **`classifyTodayCard(input: { weekPlan: WeekPlan; todayIdx: number; today: string; checks: CheckMap; setLogs: ExerciseLogMap })`**
   按以下优先级从上到下判定（6 种互斥状态）：
   - **`future`**（`weekPlan.startDate > today`）：计划属于下周；显示「第 N 周从 M月d日 开始」，按钮「查看计划」（跳转 `#/plan`），同时标记隐藏所有反馈入口。
   - **`done`**（今天有课 `type !== 'rest' && exercises.length > 0`，且全部已打卡）：显示「今天练完了」与完成摘要（课名、完成项数 `x/y`、当日已记组数/容量），次按钮「查看记录」（进 `/train/${todayIdx}`），**无主按钮**。
   - **`in_progress`**（今天有课且非全部打卡，且已有任一打卡或今日组记录 `steps.some(s => s.checked || s.loggedSets.length > 0)`）：显示课名、动作列表并标出已完成项，主按钮「继续训练 x/y」（`x` 为已完成步骤数，`y` 为总步骤数，进 `/train/${todayIdx}`）。
   - **`ready`**（今天有课且未开始）：显示课名、动作列表（名称 + 组次 `sets`），主按钮「开始训练」（进 `/train/${todayIdx}`）。
   - **`first_week_rest`**（今天休息，或无动作的异常非休息日；`weekPlan.week === 1` 且本周力量/运动日零打卡）：若有下一节未完成课，主按钮「现在就练第一课」（直接进 `/train/${nextDayIdx}`）；若全周无课则退回「查看计划」。
   - **`rest`**（其他休息日）：显示当天恢复建议（`todayPlan.tip` / 恢复项）和下一节未完成课（无则显示「本周的课都练完了」）；若有下一节未完成课，「提前练」**只用文字按钮**（`variant="link"` / `ghost`，绝不用实心主色按钮）进 `/train/${nextDayIdx}`。
3. **`getFeedbackEntryState(input: { weekPlan: WeekPlan; todayIdx: number; today: string; checks: CheckMap; feedbacks: WeekFeedback[]; todayStateKind: TodayCardState['kind'] })`**
   - `weekPlan.startDate > today`：返回 `'none'`（隐藏所有反馈入口）。
   - 周日（`todayIdx === 6`）且 `weekPlan.week > 1 || weekDone > 0`：返回周日反馈卡状态：
     - 已填过（`findWeekFeedback(feedbacks, weekPlan.week, weekPlan.cycleId)` 存在）：显示「本周反馈已填 · 修改」（次按钮）。
     - 未填过且当天没课（`todayStateKind === 'rest' || todayStateKind === 'first_week_rest'`）或当天有课已完成（`todayStateKind === 'done'`）：主按钮「填写本周反馈」。
     - 未填过且当天有课未完成（`todayStateKind === 'ready' || todayStateKind === 'in_progress'`）：次按钮「填写本周反馈」。
   - 其他日子（周一~周六，以及第 1 周周日零打卡）：返回低调入口（按钮文案「填写本周反馈」，若本周已填过也可标识已填，不渲染周日反馈大卡片）。

### 2.2 今日课卡重写（`app/src/components/TodayHero.tsx`）

- 原文件重写为今日课卡，删除渐变背景（改用 `bg-card` + 边框）、进度环 `AnimatedProgressRing`、计划周数、`compact` 模式。
- 展示由 `classifyTodayCard` 驱动的 6 态内容与操作按钮。
- 390×844 下今日课卡（含动作列表与主按钮）保持紧凑排版，确保首屏完整可见（主按钮不溢出 844px）。

### 2.3 精简今日页（`app/src/sections/Overview.tsx`）

- **布局**：1440 下用 `lg:grid-cols-12`（左 `lg:col-span-7`，右 `lg:col-span-5`），保持容器 `max-w-5xl`；390 下单栏竖排（今日课卡与主按钮位于首屏最上方）。
- **左栏（7/12）**：
  1. `TodayHero` 今日课卡。
  2. **7 天状态条**：周一到周日 7 个单元格，显示周几、有课/休息标记、完成状态（已完成 / 今天高亮 / 休息）；点击任一天切到计划页并展开聚焦该日（沿用 `planFocus`）。触控高度 ≥ 40px，390 下不横向滚动。
- **右栏（5/12）**：
  1. **周日反馈卡 / 低调反馈入口**：由 `getFeedbackEntryState` 驱动；`weekPlan.startDate > today` 时完全隐藏。
  2. **老用户补填训练目标提示**：`!profile.weightGoal` 时保留一行提示，点击打开重新定制弹窗。
  3. **一行最近体重**：展示最新一条体重（`weights` 按时间排序取最后一条）与日期，「记一笔」按钮跳到 `#/data` 并聚焦 `#bd-weight`；无记录时显示提示与「记一笔」。**体重数值在今日页只此一处**。
  4. **一行蛋白质目标**：展示每日蛋白质目标（沿用 `latest?.weight ?? profile.weightKg ?? 0` 计算，无体重时提示先记录体重），整行点击打开现有营养建议弹层。
  5. **「我的蜕变」入口**：显示条件不变（`weekPlan.week >= 4 && weights.length >= 2`），点击打开 `TransformationDialog`。
- **删除**：身体数据卡（含身高输入、体重/体脂/BMI 三格、自开始变化）、今日任务卡、5 条提醒卡（`#key-tips` 与折叠按钮）。

### 2.4 功能迁移与数据页 / 顶栏调整

1. **身高编辑迁入设置（`app/src/components/SettingsDialog.tsx` + `app/src/pages/Home.tsx`）**
   - 在 `SettingsDialog` 新增身高编辑区，保留 `100–250 cm` 校验、草稿缓冲、Enter 提交、Esc 撤销、失焦合法提交/非法回退原值行为；关闭设置弹窗时清草稿。
2. **「重新定制计划」迁入页头菜单（`app/src/pages/Home.tsx`）**
   - 在页头 `DropdownMenu` 中增加「重新定制计划」菜单项。
   - 将 `<Dialog>` 内嵌 `<Onboarding embedded ... />` 移入 `Home.tsx`，继续调用 `handleRebuild`；同时供今日页无 `weightGoal` 提示行触发。
3. **「本周 vs 上周」抽成独立组件放到数据页顶部（新建 `app/src/components/WeekCompareCard.tsx` + `app/src/sections/BodyData.tsx`）**
   - 抽出原 `Overview` 中的「本周 vs 上周」卡片与 `CompareRow` 为 `WeekCompareCard`（调用 `compareWeeks`），**不包含「填写本周反馈」按钮**。
   - 放置在 `BodyData.tsx` 最顶部（`TrainingCalendarCard` 之前）；`Home.tsx` 向 `BodyData` 传递 `weekPlan`、`checks` 及 `focusWeightToken`（从今日页「记一笔」进入时自动聚焦并滚动到 `#bd-weight`）。
   - `BodyData` 对 `weekPlan` / `checks` 设为可选以兼容现有独立单测（传入时渲染 `WeekCompareCard`）。
4. **计划 / 数据页顶部进行中条（`app/src/pages/Home.tsx`）**
   - 移除 `TodayHero compact` 的渲染。
   - 在 `tab !== 'today'` 且今天状态为 `in_progress` 时，在 `TabsList` 下方显示一行「训练进行中 x/y · 继续」，点击跳转 `/train/${todayIdx}`；否则不显示任何占位条。

### 2.5 UI 与对比度约束

- 每屏最多一个实心主色按钮（`bg-primary` / 默认 `Button`）。
- 卡片使用 `bg-card` + 边框，不用渐变。
- 文字不小于 `12px`（无 `text-[10px]` / `text-[11px]`、无低透明度 `text-white/40..80` 或 `text-muted-foreground/60..70`）。
- 390 / 768 / 1440 均无横向滚动；深浅色均使用主题变量。

---

## 3. 边界（明确不做）

- 不改计划页内部（日卡结构、折叠规则、记组弹窗等留给任务 3）。
- 不改数据页其他模块（训练日历、体重录入表单、趋势图、历史表保持现状）。
- 不改反馈表单（`Feedback.tsx`）与计划引擎（`planEngine.ts`）。
- 不新增依赖或 `localStorage` key；不破坏 `fitupLocalKeys()` 的删除权。
- 不碰数据层（`CloudState` / `useCloudStorage` in `store.ts`、`sync.ts`、`app/supabase/schema.sql`、RLS）；`loadError` 期间仍禁止自动回写云端。
- 不借机拆分 `Home.tsx`。

---

## 4. 需要改写或迁移的旧断言清单

以下现有单测与 E2E 用例断言了将被删除或迁移的旧 UI，任务 2 必须同步改写/迁移（迁移功能的断言跟到新位置，不能直接删除）：

### 4.1 单元测试（`app/src/test/`）

| 文件 | 原用例 / 断言位置 | 冲突原因 | 改写 / 迁移方式 |
|---|---|---|---|
| `uiPolish.test.tsx` | `关键提醒折叠`（L58–81） | 删除了 5 条提醒卡与 `#key-tips` | 改为验证精简后的今日页核心元素（7 天状态条、一行体重、一行蛋白质目标，无旧提醒列表） |
| `uiPolish.test.tsx` | `完成度数字去重`（L83–102） | 「本周 vs 上周」迁往 `WeekCompareCard` / `BodyData` | 拆分：`WeekCompareCard` 断言三行对比且无「已打卡」「周进度」且无反馈按钮；今日页断言有反馈按钮 |
| `uiPolish.test.tsx` | `英雄卡与周数口径`（L104–163） | 删除了进度环、`计划周数`与「去练周一」按钮 | 改写为验证新 `TodayHero` 无进度环/计划周数，以及普通休息日 vs `week=1` 零打卡休息日按钮差异 |
| `uiPolish.test.tsx` | `可读性约定`（L221–245） | 检查清单需纳入新文件 | 保留全部校验，并把 `src/components/WeekCompareCard.tsx` 加入 `files` 数组 |
| `p1Batch2.test.tsx` | `TodayHero 周末休息且下次训练回到下周一时提示软着陆文案`（L287–305） | 不再渲染「去练周一」按钮与旧软着陆文案 | 改写为新 `TodayHero` 普通休息日用例：有未完成课时显示「提前练」文字按钮，全完成时显示「本周的课都练完了」 |
| `p1Batch3.test.tsx` | `TodayHero 紧凑态与完整态使用深梯次渐变且紧凑按钮高度 >= 40px`（L156–175） | 删除 `compact` 与渐变背景 | 改写为验证 `TodayHero` 使用 `bg-card` 边框无渐变、主按钮触控高度 ≥ 40px；在 `home.test.tsx` 测进行中提示条 |
| `p2Batch5.test.tsx` | `Overview 身高输入缓冲草稿并在合法失焦时提交`（L49–78） | 身高编辑已从 `Overview` 迁至 `SettingsDialog` | **迁移**该测试到 `SettingsDialog`（保留 100–250 校验、合法提交与非法回退，并补充 Enter / Esc 测试） |
| `overview.transformation.test.tsx` | L55 断言卡片底部有「重新定制我的计划」按钮 | 重新定制按钮已迁入 `Home` 页头菜单 | 移除 `Overview` 内的重新定制按钮断言，保留蜕变入口条件边界断言；在 `home.test.tsx` 补页头菜单打开重新定制的测试 |
| `home.test.tsx` | L206 点击「开始今日训练」、L229 点击紧凑卡「去训练」 | 主按钮改名「开始训练」；紧凑卡已删，改为顶部进行中提示条 | 更新按钮为 `/开始训练/`；L212–240 改为渲染进行中状态并点击「训练进行中 1/5 · 继续」进 `/train/0`，同时断言非进行中时不显示提示条 |

### 4.2 E2E 用例（`app/e2e/`）

| 文件 | 原步骤 / 断言 | 冲突原因 | 改写 / 迁移方式 |
|---|---|---|---|
| `core-flows.spec.ts` | L71 点击「重新定制我的计划」按钮 | 入口已移入页头「菜单」 | 改为点击 `菜单` → `menuitem`「重新定制计划」，保留后续切换到健身房并重置为第 1 周的断言 |
| `feedback-preview.spec.ts` | L8–22 今日页点「填写本周反馈」→ 应用第 2 周 | 应用第 2 周后，今日页应进入「第 2 周从…开始」态且隐藏反馈入口 | 保留点击「填写本周反馈」→ 保存 → 应用第 2 周流程，补充验证返回 `#/today` 时显示下周未开始提示且反馈按钮隐藏 |
| `visual-ui-polish.spec.ts` | L56–63 点击「查看全部」/「收起提醒」 | 5 条提醒展开控件已删除 | 移除点击「查看全部」/「收起提醒」的步骤，只保留 390 / 1440 深浅色首屏截图 |

---

## 5. 验收标准与验证步骤

### 5.1 功能与交互验收标准

1. 训练日两次点击内进入训练（打开今日页 → 点击「开始训练」或「继续训练 x/y」直接进 `#/train/:dayIdx`）。
2. 未完成且已有打卡或今日组记录时显示「继续训练 x/y」并在列表标出已完成项；全部完成后显示「今天练完了」与摘要、次按钮「查看记录」，且**没有主按钮**。
3. 普通休息日不出现「去练」主按钮，仅提供「提前练」文字按钮；`week=1` 且本周零打卡的休息日出现「现在就练第一课」主按钮并直接进下一节未完成课。
4. 计划属于下周（`weekPlan.startDate > today`）时不显示今日课、显示「第 N 周从 M月d日 开始」与「查看计划」，且隐藏所有反馈入口。
5. 体重数值在今日页只出现一次；点击「记一笔」切换到 `#/data` 并聚焦 `#bd-weight`。
6. 身高编辑（`100–250` 校验 + Enter / Esc / 失焦）可在设置弹层正常使用；「重新定制计划」可在页头菜单触发；「本周 vs 上周」位于数据页顶部且不带反馈按钮；计划 / 数据页仅在今天训练进行中时显示一行「训练进行中 x/y · 继续」。
7. 390×844 下今日课卡（含主按钮）完整在首屏，390 / 768 / 1440 无横向溢出，1440 为 `7/12 + 5/12` 两栏，每屏最多一个实心主色按钮。

### 5.2 验证步骤

1. **红灯先行（`test:` 提交排在 `feat:` 之前）**：
   - 先为 `classifyTodayCard`（6 个状态、边界如空动作日）、`findNextIncompleteDay`（今天之后 → 本周更早 → 全练完）、`getFeedbackEntryState`（下周隐藏、周日各分支、工作日低调入口）写失败单测，日期使用 `vi.useFakeTimers({ toFake: ['Date'] })` 固定系统时间。
2. **组件与集成测试**：
   - 覆盖 `TodayHero` 6 态、`Overview`（7 天条、体重唯一性、蛋白质入口、老用户补填提示、蜕变条件、反馈入口显示/隐藏）、`SettingsDialog` 身高校验与按键行为、`WeekCompareCard` 与 `BodyData` 聚焦 `#bd-weight`、`Home` 进行中提示条与页头重定制菜单。
3. **E2E 与视觉验收**：
   - 更新 `core-flows.spec.ts`、`feedback-preview.spec.ts`、`visual-ui-polish.spec.ts`。
   - 新增 `@visual` spec（如 `e2e/visual-today-focus.spec.ts`）：覆盖 **未开始、训练中、完成、休息日、下周已就绪** 5 态 × `390 / 1440` × `深色 / 浅色`（共 20 张截图），留档 `docs/e2e-screenshots/2026-12-22-today/`；并用 `getBoundingClientRect()` 校验 390×844 下今日课卡与主按钮完全在首屏内（`bottom <= 844`）且无横向溢出。
4. **本地快检与门禁（`app/` 目录执行）**：
   - `npm run lint`（0 error）
   - `npm run test:types`（0 error）
   - `npm run test`（全部通过）
   - `npm run build`（通过）
   - `npm run test:e2e`（`@smoke` 全绿）
   - `npm run test:offline`（`@offline` 全绿）
   - `npm run test:visual`（跑完后核对 `git status`，`git checkout` 还原无关既有截图，只保留 `docs/e2e-screenshots/2026-12-22-today/`）

---

## 6. 分工规划（L 级流程）

| 阶段 | 执行者 | 内容 |
|---|---|---|
| 研发实现 | Flash 档研发子代理 | 按本方案先写红灯测试（`test:`），再实现纯函数、组件迁移与更新受影响单测/E2E（`feat:`） |
| 独立测试 | 独立测试子代理（未参与实现） | 补测、关键逻辑变异验证、全量跑单测与 Playwright（`@smoke` / `@offline` / `@visual`）及首屏几何校验 |
| 独立审阅 | 审阅子代理（高档模型，未参与实现） | 按 `AGENTS.md` §3 双轴审阅（Standards + Spec），P0/P1 清零 |
| 合并 | 用户 | CI 全绿 + 审阅通过后由用户合并 |

---

## 7. 已确认决策

1. **周日「当天有课且已完成」时的反馈卡按钮级别**：此时今日课卡只剩「查看记录」次按钮，周日反馈卡的「填写本周反馈」设为**主按钮**（实心主色），既符合每屏一个主按钮，也顺理成章引导练完收尾。
2. **第 1 周周日零打卡新用户的反馈入口**：延续 `p1Batch2`「不对第 1 周周日零打卡新用户展示紧迫型周日催交卡片」原则，此场景不渲染周日反馈卡片，但仍保留与其他日子一致的低调「填写本周反馈」次按钮——确保 `feedback-preview.spec.ts` 在周日执行时也能找到入口且不催新用户。
3. **「体重只出现一次」与蛋白质计算回退**：今日页的「一行最近体重」仅展示 `weights` 实际记录（无记录显示「暂无体重记录」，不回退展示 `profile.weightKg`）；「一行蛋白质目标」沿用 `latest?.weight ?? profile.weightKg ?? 0` 计算克数（若两者皆无才提示先记录体重），页面上仅在「一行最近体重」展示体重数值。
4. **7 天状态条位置与「下周已就绪」点击行为**：7 天状态条置于今日课卡下方（桌面端同在左栏 `7/12`），避免撑高今日课卡影响 390×844 首屏；`weekPlan.startDate > today` 时 7 天状态条仍可点击跳到计划页预览下周，仅隐藏全部反馈入口。

---

## 8. 验收结果

- **分支 / PR**：`feat/today-focus`（待发起 PR 并由用户合并）

### §5.1 验收标准逐条结果

1. **训练日两次点击内进入训练**：通过（`TodayHero` `ready`/`in_progress` 态单次点击「开始训练」或「继续训练 x/y」进入 `#/train/:dayIdx`，`todayFocus.test.tsx` + `home.test.tsx` + `visual-today-focus.spec.ts` 验证）。
2. **进行中显示「继续训练 x/y」，完成后无主按钮**：通过（`workout.test.ts` + `todayFocus.test.tsx` 校验 `done` 态显示「今天练完了」、摘要与次按钮「查看记录」，`data-variant="default"` 为 0；`visual-today-focus.spec.ts` 浏览器几何校验 `expectPrimary: false`）。
3. **普通休息日无「去练」主按钮，首周零打卡休息日显示「现在就练第一课」**：通过（`workout.test.ts`、`uiPolish.test.tsx`、`p1Batch2.test.tsx`、`todayFocus.test.tsx`、`home.test.tsx`、`visual-today-focus.spec.ts`）。
4. **下周计划（`weekPlan.startDate > today`）不显示今日课且隐藏反馈入口**：通过（`workout.test.ts`、`todayFocus.test.tsx`、`home.test.tsx`、`e2e/feedback-preview.spec.ts`、`visual-today-focus.spec.ts`）。
5. **体重在今日页只出现一次，「记一笔」聚焦 `#bd-weight`**：通过（`todayFocus.test.tsx` 验证空体重不回退展示 `profile.weightKg` 且单页面仅一处体重数值；`home.test.tsx` 验证点击「记一笔」跳 `/data` 聚焦 `#bd-weight`，切回再手动切回 `/data` 不再误聚焦）。
6. **功能迁移与进行中提示条**：通过（`SettingsDialog` 身高校验与 Esc 行为在 `p2Batch5.test.tsx` 验证；页头菜单「重新定制计划」在 `home.test.tsx` 与 `core-flows.spec.ts` 验证；`WeekCompareCard` 置顶 `BodyData` 且无反馈按钮在 `uiPolish.test.tsx` 与 `todayFocus.test.tsx` 验证；计划/数据页进行中条在 `home.test.tsx` 验证）。
7. **多端响应式与几何验收**：通过（`visual-today-focus.spec.ts` 在真实 Chromium 下校验 5 态 `390×844` 今日课卡与主按钮完整在首屏 `bottom <= 844`，且 `390` / `768` / `1440` 均无横向滚动）。

### 命令与用例统计（最终修改后全部重跑通过）

- `npm run lint`：通过（0 error）
- `npm run test:types`：通过（0 error）
- `npm run test`：通过（**50 个测试文件 / 616 条用例**，含 `workout.test.ts` 73 条、`todayFocus.test.tsx` 13 条、`home.test.tsx` 13 条、`uiPolish.test.tsx` 13 条、`p1Batch2.test.tsx` 12 条、`p1Batch3.test.tsx` 11 条、`p2Batch5.test.tsx` 8 条、`overview.transformation.test.tsx` 3 条）
- `npm run build`：通过（3482 个模块，构建耗时 14.66s）
- `npm run test:e2e`（`@smoke`）：**8 条通过**（48.7s）
- `npm run test:offline`（`@offline`）：**5 条通过**（59.7s）
- `npm run test:visual`（`@visual`）：**8 条通过**（1.7m）；5 态 × 390/1440 × 深浅色共 **20 张截图** 留档于 `docs/e2e-screenshots/2026-12-22-today/`（无关既有截图已 `git checkout` 还原）。

### 独立测试与变异验证

- 独立测试代理完成 9 条边界/集成补测，并对 7 项核心逻辑做单点变异（`startDate > today` 优先级、忽略 `loggedSets`、`first_week_rest` 漏判 `weekDone === 0`、`findNextIncompleteDay` 漏回绕、`getFeedbackEntryState` `future` 返回、第 1 周周日零打卡误返回大卡、`Home` 进行中条误显示），对应单测全部失败捕获，随后完整还原产品代码。

### 独立审阅裁定

- 独立高档审阅代理按 Standards + Spec 双轴审阅通过，**P0 / P1：无**。
- 裁定并已修复 1 项 P2 与 2 项 P3：
  1. **P2**：离开或完成聚焦后重置 `focusWeightToken`（`Home.tsx` + `BodyData.tsx` `onWeightFocused`），避免后续手动切回「数据」Tab 时再次误聚焦滚动。
  2. **P3**：`future` 态下 7 天状态条不标注 `（今天）`；「记一笔」按钮触控高度统一为 `min-h-10`。
- 另外在 `test:visual` 实测中发现并修复 `SettingsDialog` 打开自动聚焦身高输入框导致未编辑草稿时按 `Esc` 无法关闭弹层的问题（仅当 `heightDraft !== null` 时拦截 `Esc` 撤销草稿）。

### 偏离项与未做项

- **未做真机实测**：端到端与视觉验证均在本地 Chromium + mock Supabase 后端完成，未在真实移动设备或真后端做人工点检。
- **沙盒环境执行方式**：本地验证中 `npm` 与 Playwright 拉起服务在 Windows 沙盒受 `readlink` 权限限制，改为直接调用 `node ./node_modules/...` 或在沙盒外执行 `npm run test:e2e` / `test:offline` / `test:visual`，不影响 CI 标准脚本。

