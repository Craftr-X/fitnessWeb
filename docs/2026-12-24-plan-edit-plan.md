# 允许调整本周的课（任务 4）

- **级别**：L（视觉）。不动数据层。
- **分支**：`feat/plan-edit`（从最新 `main` 切出）
- **前置**：任务 1（`#/train/:dayIdx`、PR [#77](https://github.com/Craftr-X/fitnessWeb/pull/77)）、任务 3（计划页列表+详情、PR [#79](https://github.com/Craftr-X/fitnessWeb/pull/79)）、任务 5（建议重量、PR [#80](https://github.com/Craftr-X/fitnessWeb/pull/80)）均已合入 `main`。
- **状态**：已实现待合并（分支 `feat/plan-edit`，PR [#81](https://github.com/Craftr-X/fitnessWeb/pull/81)）；独立测试与独立双轴审阅完成，P0 / P1 清零，P2-1 / P3-2 已修复并复审通过（2026-12-25）。

---

## 1. 目标

用户能在本周内灵活**加 / 删动作、调整组数（1–6 组）、挪动训练日（含挪到周日）**，并在**训练进行中也能临时换动作**；同时手动改组数不会被误报成「上周反馈的调整」。

解决当前痛点：
- 没时间、器械被占或状态不佳时，只能在计划页做平替或顺延到下一个休息日，无法加减动作、增减组数或主动改到指定日期（包括周日）；
- 进到训练页后发现器械被占，必须退回计划页才能换动作；
- 手动改组数后，计划页顶部差异说明会将其误算为「上周反馈调整」。

---

## 2. 改动点

### 2.1 纯函数模块（新增 `app/src/lib/planEdit.ts`，导出 `buildRestDay`）

先导出 `app/src/lib/planEngine.ts` 里的 `buildRestDay`（不改其逻辑），再新建 `app/src/lib/planEdit.ts`，全部函数不修改入参：

1. **统一结果类型**：
   - 编辑类函数返回 `{ ok: true; plan: WeekPlan; checks: CheckMap } | { ok: false; reason: string }`（或按需附带 `activity`），确保拒绝操作明确返回原因，不会静默失败或丢记录。
2. **`addExercise(plan, dayIdx, exercise, checks)`**：
   - 不允许同一天出现重名动作（`day.exercises.some(e => e.name === exercise.name)` → 拒绝并说明原因）。
   - 插入位置：插到**最后的拉伸**之前（从末尾反向查找 `!parseSetTarget(ex.sets) && ex.name.includes('拉伸') && !ex.name.startsWith('热身')`，避免误匹配开头的热身动态拉伸）；没有拉伸则放在 `day.exercises` 末尾。
   - **重排 `checks`**：仅重排 `${plan.week}:${dayIdx}:*` 键——原下标 `>= insertIdx` 的键顺移 `+1`；其余周、其余天与 `< insertIdx` 保持不变。
3. **`removeExercise(plan, dayIdx, exIdx, checks)`**：
   - 只能删可记组动作（`parseSetTarget(ex.sets) !== null`），热身/拉伸拒绝删除；
   - 至少保留 1 个可记组动作（可记组总数 `<= 1` 时拒绝删除）；
   - 目标动作已打卡（`checks[\`${plan.week}:${dayIdx}:${exIdx}\`] === true`）时拒绝删除并返回原因；
   - **重排 `checks`**：删除 `exIdx` 后，`${plan.week}:${dayIdx}:*` 中原下标 `> exIdx` 的键前移 `-1`；其余键保持不变。
4. **`changeSetCount(plan, dayIdx, exIdx, nextCount)`**：
   - 仅修改可记组动作的「`N 组`」数字，范围钳制在 `1–6`（`Math.min(6, Math.max(1, Math.round(nextCount)))`）；次数区间或秒数保持原样不变（如 `3 组 × 8-12 次` → `5 组 × 8-12 次`，`3 组 × 45-60 秒` → `2 组 × 45-60 秒`）。
5. **`moveTrainingDay(plan, fromIdx, toIdx, checks)`**：
   - 仅允许从训练日（`type !== 'rest' && exercises.length > 0`）挪到其他不同日期（`0–6`）；
   - **拒绝规则**：来源日有任何打卡，或目标日是有打卡的训练日（`type !== 'rest'` 且存在打卡）时，拒绝移动并返回明确原因；
   - **交换与日期修正**：交换 `days[fromIdx]` 与 `days[toIdx]` 并修正 `day` 为对应周几（`周一`~`周日`），**不写 `skippedDays`**；
   - **目标休息日处理**：若目标日是休息日，清除该休息日原来的打卡（`clearChecksForDays`）；若目标是**周日复盘日**（`toIdx === 6 && toDay.type === 'rest'`），用 `buildRestDay(DAY_NAMES[fromIdx], false)` 把来源日改成普通休息日（`休息 / 主动恢复`），避免把「本周复盘 + 填写本周反馈」带到周中。
6. **`replaceExercise({ plan, dayIdx, exIdx, replacement, checks, activity, date })`**：
   - 抽离现有 `WeeklyPlan` 换动作逻辑：就地替换 `exercises[exIdx]`，清除 `${plan.week}:${dayIdx}:${exIdx}` 的打卡，若原本已打卡则调用 `bumpActivity(activity, date, -1)`；供计划页和训练页共用。
7. **候选肌群映射与列表辅助**：
   - 提供 `editableGroupFromFocus(focus)`（把 `push`→`chest`、`pull`→`back`、`fullbody`→`chest`，其余肌群直接返回对应值）与 `buildExerciseCandidates(...)`（封装 `listAlternatives`，沿用 `equipment`、`experience`、`week`、上周 `difficulty`、`tuneByGoal`、`injuries` 与 `excludeNames`）。

### 2.2 反馈调整过滤纯函数（`app/src/lib/planDiff.ts`）

- 新增纯函数 `diffFeedbackAdjustment(profile, weekPlan, feedbacks)`（或 `filterFeedbackDiff`）：
  1. 当 `!profile || weekPlan.week <= 1` 或找不到同 `cycleId` 的第 `week - 1` 周反馈时返回 `null`；
  2. 用同一 `profile`、`weekPlan.week` 重建无反馈基准计划 `baseline = buildWeekPlanFromProfile(profile, weekPlan.week)` 与带上周反馈的引擎计划 `expected = buildWeekPlanFromProfile(profile, weekPlan.week, lastFb)`；
  3. 先对 `baseline` 与 `weekPlan` 计算 `diffWeekPlans(baseline, weekPlan, { ignoreManualEdits: true })`，再逐条校验 `expected`：仅保留 `expected.days[c.dayIndex]?.exercises` 对应位置（同动作名）的 `sets` 与 `c.to` 完全一致的变化条目，并据此重新汇总 `dayCount`、`direction`、`totalSetsDelta`。
  4. 手动改组数（无论是否偏离引擎值，或基准原本无变化而被手动改动）都不会被误报成「上周反馈的调整」。
- `WeeklyPlan.tsx` 改用该纯函数计算 `planDiff`。

### 2.3 共享动作替换弹层与新增弹层（`app/src/components/`）

1. **抽出 `app/src/components/ReplaceExerciseDialog.tsx`**：
   - 从 `WeeklyPlan.tsx` 抽成独立组件供计划页与训练页共用；保持 `有示范` 徽标与候选用量展示。
2. **新增 `app/src/components/AddExerciseDialog.tsx`（或同级对话框组件）**：
   - 顶部 6 个肌群切换标签：**胸 / 背 / 肩 / 手臂 / 腿 / 核心**，默认选中当前日对应肌群（`editableGroupFromFocus(day.focus)`）。
   - 候选来自 `listAlternatives`（沿用当前 `profile` 的器械、经验、伤病、目标调节与本周 `week` / `week - 1` 难度，自动排除当天已存在的动作）。
   - 每条候选展示动作名、组次、`note` 与动作示范预览按钮（外层不用 `<button>` 包裹 `ExerciseDemoButton`，避免非法嵌套 button），点选即插入当天并关闭弹层。
3. **新增「挪到…」日选择弹层（或局部组件 `MoveDayDialog`）**：
   - 列出周一到周日 7 天：标出当前日、休息/训练类型与已有打卡提示；不可选的目标（当前日、有打卡的训练日）禁用并显示原因；选择目标日即调用 `moveTrainingDay`。

### 2.4 计划页「调整这天」（`app/src/sections/WeeklyPlan.tsx`）

- **状态**：增加 `editingDay: number | null`（记录当前处于调整模式的日下标；切换选中日或周次时退出调整模式）。
- **按钮与范围**：
  - **力量日（`day.type === 'strength'`）**：在日详情操作区提供「**调整这天**」次按钮；进入调整模式后，操作区主按钮变为「**完成调整**」（`variant="default"`，替代正常态的「进入训练」主按钮，保证每屏最多 1 个实心主色按钮）。
  - **调整模式下的动作行**：
    - 可记组动作（`parseSetTarget(ex.sets) !== null`）：显示 `−` / 组数 / `+`（范围 1–6，触控 `>= 44px`）、「换」按钮、「删」按钮（**红色文字按钮** `variant="ghost" text-red-600 dark:text-red-400`，不用实心红）。点「删」时：若已打卡或仅剩 1 个可记组动作，给出明确提示并拒绝；否则弹出 `AlertDialog` 二次确认后再执行 `removeExercise`。
    - 不可记组动作（热身/拉伸）：保持只读，不显示加减组数/换/删。
  - **调整模式底部**：
    - 固定提示文案：**「只改本周；沿用本周计划时会一起带走」**；
    - 「**加动作**」按钮（打开 `AddExerciseDialog`）；
    - 「**挪到…**」按钮（若来源日已有打卡，点击/旁注明确提示不可挪动原因；否则打开目标日选择，成功后展开/选中目标日并更新 `checks`）。
  - **专项运动日（`day.type === 'sport'`）**：仅提供「**挪到…**」（若已有打卡则提示不可挪），不提供加/删/改组数。
  - **1440 桌面端**：直接在右侧详情面板内切换调整模式，不另开页面。

### 2.5 训练页「换动作」（`app/src/sections/TrainSession.tsx` + `app/src/pages/Home.tsx`）

- `Home.tsx`：向 `<TrainSession>` 传入 `setWeekPlan={setWeekPlan}`。
- `TrainSession.tsx`：
  - `Props` 新增可选 `setWeekPlan?: (v: WeekPlan | ((p: WeekPlan) => WeekPlan)) => void`（保持现有测试兼容）。
  - 在记组步骤（`step.kind === 'sets'` 且 `dayPlan.type === 'strength'`、`groupFromFocus(dayPlan.focus)` 存在且 `setWeekPlan` 存在）操作区增加「**换动作**」次按钮，点击打开共享的 `ReplaceExerciseDialog`。
  - 选中替换动作后：
    1. 调用 `replaceExercise` 更新 `weekPlan`、`checks`、`activity`；
    2. 清理当前步骤的本地草稿（`draft`、`editing`、`extraTargets[step.index]`、`addingExtra[step.index]`）；
    3. **保留旧动作在 `setLogs` 下已记录的组数**（`setLogs` 按动作名索引天然保留），并用 toast 明确提示用户（若当天已记组则提示「已替换为『新动作』，『旧动作』已记录的 N 组已保留」）；
    4. 界面立即切换为新动作，并按新动作自身的历史/建议重量预填。

---

## 3. 边界（明确不做）

- 不做拖拽排序、撤销/重做历史栈、自建动作、修改次数区间（如把 8-12 改成 6-8）、跨周保存自定义模板。
- 不修改计划生成规则（`buildWeekPlanFromProfile`、`buildNextWeekPlan`、`copyWeekPlanFromProfile` 逻辑不变，仅导出 `buildRestDay`）。
- 不新增依赖或 `localStorage` key；不修改 `types/index.ts` 数据结构、`store.ts` 的 `CloudState` / `useCloudStorage`、`sync.ts`、`app/supabase/schema.sql`、RLS。
- 不借机拆巨型组件 `WeeklyPlan.tsx` / `Home.tsx`（仅抽出共享弹层 `ReplaceExerciseDialog` / `AddExerciseDialog`）。

---

## 4. UI 与无障碍要求

- **390 移动端**：调整模式下每行可单手操作，所有按钮触控高度 `>= 44px`（`min-h-11`），无横向滚动。
- **1440 桌面端**：在右侧详情内就地编辑，不另开页面。
- **颜色与按钮规范**：删除用红色文字按钮（不用实心红）；每屏最多 1 个实心主色按钮（正常态为「进入训练」，调整模式为「完成调整」）；深浅色均使用主题变量，无渐变，文字 `>= 12px`（满足 `uiPolish.test.tsx` 与 `p1Batch3.test.tsx` 约定）。

---

## 5. 验收标准与验证步骤

### 5.1 验收标准

1. **增删不串位**：首 / 中 / 末位置新增或删除动作后，其余已打卡动作的 `checks` 状态完全对齐对应动作，不串位。
2. **组数边界与持久化**：组数限 `1–6` 组（1 时不可再减，6 时不可再加），次数/秒数不变，刷新页面后修改仍在。
3. **挪动训练日**：可挪到空闲休息日、未打卡训练日或周日复盘日；挪到周日时原位置变为普通休息日（`休息 / 主动恢复`），且不写 `skippedDays`；目标休息日原有打卡被清除。
4. **防静默丢记录**：已打卡动作禁止删除并给出明确原因；来源日有打卡或目标训练日有打卡时禁止挪动并给出明确原因；训练中换动作后旧动作已记录组保留在旧动作名下并提示用户。
5. **反馈过滤与沿用**：手动改组数不被 `planDiff` 误报为「上周反馈调整」；页面固定写明「只改本周；沿用本周计划时会一起带走」，且「沿用本周」能带走本周调整结果。

### 5.2 验证步骤

1. **红灯先行（`test:` 提交排在 `feat:` 之前）**：
   - 新建 `app/src/test/planEdit.test.ts`：覆盖 `addExercise`（首/中/末位置、`checks` 顺移、无拉伸放末尾、同天重名拒绝）、`removeExercise`（首/中/末位置 `checks` 前移、不可删热身/拉伸、至少留 1 个、已打卡拒绝）、`changeSetCount`（1–6 边界、次数/秒数不变）、`moveTrainingDay`（挪到休息日清除休息日打卡、挪到未打卡训练日交换、挪到周日复盘日原位变普通休息日、来源日/目标训练日有打卡拒绝、不写 `skippedDays`）、`replaceExercise`（清打卡 + 扣减 `activity`）、`diffFeedbackAdjustment`（手动改组数不被误报、真实反馈调整正常展示）。
   - 在 `weeklyPlan.swap.test.tsx`（或新组件测试 `planEdit.ui.test.tsx`）与 `trainSession.test.tsx` 补组件失败测试：计划页调整模式加/删/改组/挪日期与「只改本周」文案、运动日仅挪日期、沿用本周带走调整；训练页换动作保留旧组记录提示并按新动作历史预填。
2. **实现（`feat:`）**：
   - 实现 `planEdit.ts`、`planDiff.ts`、共享弹层、`WeeklyPlan.tsx`、`TrainSession.tsx`、`Home.tsx`。
3. **E2E 与视觉验收（`test:` / `docs:`）**：
   - 新增 `@smoke`（e2e）：在周一加一个动作、改组数，刷新后仍在（可放 `app/e2e/plan-edit.spec.ts`）。
   - 新增 `@visual`（`app/e2e/visual-plan-edit.spec.ts`）：覆盖 **调整模式、加动作弹层** 两态 × `390 / 1440` × `深色 / 浅色`（共 8 张截图），存 `docs/e2e-screenshots/2026-12-24-plan-edit/`，并校验 `390 / 768 / 1440` 无横向滚动与按钮触控高度。
4. **本地门禁（`app/` 目录执行）**：
   - `npm run lint`（0 error）
   - `npm run test:types`（0 error）
   - `npm run test`（全量通过）
   - `npm run build`（通过）
   - `npm run test:e2e`（`@smoke × 3` 稳定全绿）
   - `npm run test:offline`（`@offline` 全绿）
   - `npm run test:visual`（跑完后核对 `git status`，`git checkout` 还原无关既有截图，只保留 `docs/e2e-screenshots/2026-12-24-plan-edit/`）

---

## 6. 分工规划（L 级流程）

| 阶段 | 执行者 | 内容 |
|---|---|---|
| 研发实现 | 研发子代理 | 先提交红灯测试（`test:`）→ 实现纯函数、弹层、计划页与训练页交互（`feat:`）→ 补 `@smoke` / `@visual` → 本地全量门禁 |
| 独立测试 | 独立测试子代理（未参与实现） | 补测边界、核心逻辑变异验证（序号重排/拒绝规则/组数边界/周日挪动/反馈过滤）、全量跑单测与 Playwright（`@smoke × 3` / `@offline` / `@visual`） |
| 独立审阅 | 审阅子代理（高档模型，未参与实现） | 仅读本方案与 `git diff main...feat/plan-edit`，按 `AGENTS.md` §3 双轴审阅，P0/P1 清零 |
| 合并与收尾 | 用户合并 → PM 按 §6 回填 | CI 全绿 + 审阅通过后由用户合并 |

---

## 7. 已确认决策（2026-12-24 用户确认）

1. **「挪到…」的交互方式**：采用轻量 `Dialog`（列出周一到周日及当前状态/不可挪原因），与换动作、加动作统一。
2. **截图目录命名**：使用 `docs/e2e-screenshots/2026-12-24-plan-edit/`。
3. **执行模型配置**：研发子代理使用当前高档模型（`inherit`），独立审阅使用高档模型（`inherit`）。

---

## 8. 验收结果回填（2026-12-25）

- **提交顺序**：`docs:`（方案）→ `test:`（红灯）→ `feat:`（实现）→ `test:`（e2e 用例、几何断言等过渡稳态、UI 测试精确断言）→ `docs:`（8 张截图留档）→ `test:`（独立补测）→ `test:`（审阅 P2-1 / P3-2 的用例，先红）→ `fix:`（挪日清除残留顺延标记）→ `test:`（沿用本周用例消除二次确认的墙钟依赖）→ `docs:`（收尾回填）。
- **独立测试（L 级，独立测试子代理）**：变异验证 21 条（序号重排 / 拒绝规则 / 组数边界 / 周日挪动 / 反馈过滤），20 条被既有用例杀死；1 条存活（`changeSetCount` 去掉 `Math.round`）已由补测用例「非整数组数四舍五入」杀死；连同跨天同名放行、`false` 打卡键删除、挪日入参边界共新增 4 例；未发现实现缺陷。
- **审阅裁定（独立双轴，Standards + Spec）**：首轮 P0 = 0，P1 = 0，P2 = 2，P3 = 5；增量复审（审阅修复 `b3fed8b` / `cb5878b`、用例加固 `d0d9266`）均确认闭环、无新增问题，最终 P0 = 0，P1 = 0。
  - **已修**：P2-1——`moveTrainingDay` 不清除目标槽位残留的 `skippedDays`（「顺延今日训练」之后再把别的课挪回原位，训练日会错误显示「已顺延」，`planDiff` 也会整天跳过），修复为清除 `fromIdx` / `toIdx` 两个位置的残留标记并补 2 条单测；P3-2——「沿用本周计划会带走本周的加动作与改组数结果」原只断言改组数，已补加动作步骤与第 2 周动作列表断言。
  - **另立待办**：P2-2——`loginAndOnboardDumbbell` 与 `e2e/helpers.ts` 的 `loginAndOnboard` 重复；`main` 上同名夹具已有 4 份，本任务不做跨文件重构，统一去重记入 `TODO.md`。
  - **保留**：P3-1——`replaceExercise` 的 `activity` / `date` 在两个 UI 调用点未被采用（调用点自行扣减，行为正确）；P3-3——`DAY_NAMES` 第三份重复（收敛需改 `store.ts`，属数据层边界）；P3-4——同天加动作后，插入点之后的反馈调整不进入差异卡片（`main` 既有的下标对位方式，本分支未恶化），记为已知局限。
  - **接受**：P3-5——删除二次确认弹窗使用实心 destructive 按钮（方案约束的是行内「删」按钮，弹层写法与训练页既有做法一致）。
- **偏离项**：
  - `moveTrainingDay` 在方案「不写 `skippedDays`」之外增加了「清除两个位置的残留标记」——方案未覆盖「顺延后再挪回原位」的组合，属审阅发现的缺口，PM 裁定补齐；入参没有标记时结果仍为 `undefined`。
  - `@visual` 几何断言在测量前先等 CSS 过渡 / 动画稳态——共用 `Button` 带 `transition-all`，进入调整模式瞬间量到的 41.8px 是过渡值（稳态 44px）；断言阈值未放宽。
  - 「沿用本周计划会带走本周的加动作与改组数结果」用例加固：二次确认窗口是组件里真实的 4 秒 `setTimeout`，而该用例是全仓库唯一真正点击第二次确认的测试，高负载下偶发失败（另一原因是补了加动作步骤后交互增多，超过 vitest 默认的 5 秒用例超时）。用例内把 4 秒窗口透传延长，并把该用例超时放宽到 30 秒，实现代码未改；放宽超时的写法在仓库已有先例（`home.test.tsx`、`accountSwitch.test.tsx`）。
- **本地门禁实跑（`app/` 目录）**：`npm run lint` 0 error；`npm run test:types` 0 error；`npm run test` **53 个文件 / 689 例全过**（较 #80 后的 `main` 净增 34 例：`planEdit` 纯函数 26 例 + 计划页调整模式 7 例 + 训练页换动作 1 例；最终状态连跑 2 次均过）；`npm run build` 通过；`npm run test:e2e`（`@smoke`）9/9（`b633119`、`0ad98b1` 上各连跑 3 次，`cb5878b` 上 1 次，均 9/9）；`npm run test:offline`（`@offline`）5/5；`npm run test:visual`（`@visual`）13/13（在 `b633119`、`0ad98b1` 上全量实跑；其后提交只改纯函数与单测，不涉及界面）。无关既有截图全部 `git checkout` 还原，仅保留本任务 8 张。
- **PR**：[#81](https://github.com/Craftr-X/fitnessWeb/pull/81)（CI 全绿后由用户合并；合并状态回填见 PR 描述）。
