# 固定每周训练日（任务 7）

- **级别**：L（数据 + 视觉）。用户已明确批准在 `Profile` 新增可选字段 `trainWeekdays?: number[]`。
- **分支**：`feat/train-weekdays`（从最新 `main` `9194281` 切出）
- **前置**：任务 1–6（PR [#77](https://github.com/Craftr-X/fitnessWeb/pull/77)–[#82](https://github.com/Craftr-X/fitnessWeb/pull/82)）均已合入 `main`。
- **状态**：已合入 `main`（PR [#83](https://github.com/Craftr-X/fitnessWeb/pull/83)，`04d6f3c`）。

---

## 1. 目标

让用户选一次每周固定练力量的星期几（周一–周日），以后本次生成、自动跨周、手动生成下周与反馈预览都自动按这几天排课；周中在计划页修改固定训练日时，只作用于下周及以后，不破坏本周已排好的课和打卡。

解决当前痛点：
- 原先只按 `trainDaysPerWeek` 固定排在一三五等默认日期，固定二四六或周末练的用户每周都要手动挪课；
- 引导页用滑块选「练几天」不够直观，用户更习惯直接勾选星期几。

---

## 2. 数据范围与硬约束

- **已授权数据字段**：仅允许在 `app/src/types/index.ts` 的 `Profile` 增加可选字段 `trainWeekdays?: number[]`（`0=周一` .. `6=周日`）。
- **不做数据迁移**：旧用户没有 `trainWeekdays` 时，排课结果必须与改动前 100% 一致；字段损坏（非数组、小数、越界值、重复值、少于 2 天或超上限）时安全回退到原有 `trainDaysPerWeek` 规则，页面不崩溃。
- **严禁改动**：不改 `app/src/lib/sync.ts`（`sanitizeRemoteUserData` 展开 `{ ...p, ... }` 已会保留未知字段）、不改 `app/src/lib/store.ts` 的 `CloudState` / `useCloudStorage`、不改 `app/supabase/schema.sql` 与 RLS；不新增依赖或 `localStorage` key；`loadError` 期间保存固定训练日仍只落本机并标 dirty，禁止自动写云端；不借机重构 `WeeklyPlan.tsx` / `Home.tsx`。

---

## 3. 改动点

### 3.1 计划引擎（`app/src/lib/planEngine.ts`）

1. **新增纯函数 `resolveTrainWeekdays(profile?: Profile): number[] | undefined`**
   - `profile?.trainWeekdays` 不是数组 → 返回 `undefined`。
   - 只保留 `0–6` 的整数（`Number.isInteger(d) && d >= 0 && d <= 6`），去重并升序排列。
   - 若画像含专项运动（`sport && sport !== 'none' && (sportHours ?? 0) > 0`），自动剔除 `5`（周六，保留给运动日）。
   - 结果少于 `2` 天，或超过上限（无运动 `6` 天，有运动 `5` 天）→ 返回 `undefined`；否则返回有序 `number[]`。
2. **扩展 `assembleWeek(groups, opts)`**
   - `opts` 新增可选字段 `trainWeekdays?: number[]`（现有调用方式不变，结果完全保持一致）。
   - 当 `opts.trainWeekdays` 存在且长度等于 `groups.length` 时，`trainSlots` 使用该数组；否则沿用原固定映射。
   - **周日处理**：若 `trainSlots.includes(6)`（用户选了周日），周日排力量课，**不被复盘休息日覆盖**；若未选周日，周日仍按 `buildRestDay(DAY_NAMES[6], true)` 生成复盘休息日。运动日固定放在周六（`5`）。
3. **接入 `buildWeekPlanFromProfile`**
   - 调用 `const trainWeekdays = resolveTrainWeekdays(profile)`。
   - 若有效，则 `trainDays = trainWeekdays.length`，肌群仍由 `splitMuscleGroups(trainDays, hasSport)` 决定，按日期先后依次放入 `assembleWeek(..., { trainWeekdays })`；若返回 `undefined`，完全走现有 `trainDaysPerWeek` 规则。
4. **`copyWeekPlanFromProfile` 保持不变**
   - 「沿用本周计划」继续原样复制本周日期安排。

### 3.2 星期选择纯函数与共用选择器组件

1. **新增纯函数模块 `app/src/lib/trainWeekdays.ts`**（不修改入参）：
   - `WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'] as const`
   - `defaultTrainWeekdaysForProfile(profile?: Profile): number[]`：
     - 若 `resolveTrainWeekdays(profile)` 有效直接返回；
     - 否则按 `profile?.trainDaysPerWeek`（结合是否有专项运动）回填原有默认槽位（`2→[0,3]`、`3→[0,2,4]`、`4→[0,1,3,4]`、`5→[0,1,2,3,4]`、`6→无运动[0,1,2,3,4,5]/有运动[0,1,2,3,4]`）；缺失时返回 `[0, 2, 4]`（一三五）。
   - `validateTrainWeekdays(days: number[], sport?: Sport, sportHours?: number)`：
     - 校验最少 2 天、无运动最多 6 天、有运动最多 5 天（有运动时周六 `5` 不可选）；不满足返回 `{ valid: false, reason }`，禁用提交并展示原因。
     - 仅选 2 天且相邻（含周日 `6` 与周一 `0` 相邻，即 `Math.abs(a - b) === 1 || (a === 0 && b === 6)`）时，返回提醒文案 **「两次都是全身训练，建议至少隔一天」**（不阻止提交）。
   - `applySportToTrainWeekdays(days: number[], nextSport: Sport, nextSportHours: number): { days: number[]; removedNote: string | null }`：
     - 从无运动切到有运动时，先去掉周六（`5`），仍超过 5 天再去掉周日（`6`），并返回用户可读提示文案。
   - `currentStrengthWeekdays(weekPlan: WeekPlan): number[]` 与 `differsFromWeekStrengthDays(weekdays: number[], weekPlan: WeekPlan): boolean`：供计划页判断固定日期与本周力量日是否不同。
2. **新增共用组件 `app/src/components/TrainWeekdaysPicker.tsx`**
   - 标题 **「每周哪几天练力量」**，右侧显示 **「共 N 天」**。
   - 周一到周日 7 个 `<button type="button">`（`grid-cols-7 gap-1`），支持键盘焦点切换与 `aria-pressed={selected}`、`aria-label`（完整「周一」..「周日」）朗读。
   - 有专项运动时禁用周六（`disabled`），下方展示说明 **「周六留给{运动名}」**（如「周六留给羽毛球」/「周六留给跑步」/「周六留给骑行」）。
   - 展示校验错误（阻塞提交）与 2 天相邻温和提示（不阻止提交）。
   - 390px 下 7 个按钮一行放下不换行、高度 `>= 44px`（`min-h-11`）、文字 `>= 12px`；选中态 `bg-primary text-primary-foreground`，未选态 `border bg-background`。

### 3.3 引导与重新定制（`app/src/pages/Onboarding.tsx`）

- 第 2 步用 `TrainWeekdaysPicker` 替换原「每周能练几天（力量）」滑块。
- 初始回填使用 `defaultTrainWeekdaysForProfile(existing)`（新用户默认 `[0, 2, 4]` 一三五；老用户优先用已有 `trainWeekdays` 否则按 `trainDaysPerWeek` 默认日期回填）。
- 切换专项运动下拉框时，调用 `applySportToTrainWeekdays` 自动剔除周六/超限时再剔除周日，并用 `toast` 或提示条告知用户。
- 提交 `makeProfile()` 同时写入 `trainWeekdays`（排序去重有效值）与 `trainDaysPerWeek: trainWeekdays.length`。
- 「先看计划」（`previewQuick`）仍固定按默认一三五（`trainWeekdays: [0, 2, 4], trainDaysPerWeek: 3`）生成预览；重新定制仍重置到第 1 周，行为不变。

### 3.4 计划页「固定训练日」与联动（`app/src/sections/WeeklyPlan.tsx` + `app/src/pages/Home.tsx`）

- `Home.tsx` 向 `<WeeklyPlan>` 传入 `setProfile={setProfile}`（`WeeklyPlan.Props` 设为可选 `setProfile?: ...` 以兼容既有独立单测）。
- `WeeklyPlan.tsx`「下周计划」区新增次按钮（`variant="outline"`）**「固定训练日」**，点击打开弹层：
  - 回填规则与引导页一致（`defaultTrainWeekdaysForProfile(profile)`）。
  - 生效日期为 `weekPlan.startDate` 加 7 天（`M月d日`）；弹层内与保存后 toast 均明确写明 **「从 M月d日 那周开始生效，本周不变」**；若所选天数与当前 `trainDaysPerWeek` / 本周力量天数不同，补充 **「每天练的部位也会重新分配」**。
  - 点击保存**只更新 `profile` 的 `trainWeekdays` 与 `trainDaysPerWeek`**，绝不修改 `weekPlan`、`checks`、`cycleId`。
- 当固定日期与当前 `weekPlan` 力量日不同时，在「沿用本周计划」按钮旁展示说明 **「会保留本周的日期安排」**。
- **联动确认**：
  - `Home.tsx` 自动跨周、`WeeklyPlan.tsx` 生成下周、`Feedback.tsx` 下周预览均调用 `buildNextWeekPlan` → `buildWeekPlanFromProfile`，自动按新 `trainWeekdays` 排课；
  - 周中保存新固定训练日后，`diffFeedbackAdjustment`（`planDiff.ts`）因 `ignoreManualEdits` 过滤，不把日期变化误报为「上周反馈的调整」；
  - 选了周日练力量时，今日页 `getFeedbackEntryState` 仍正常显示周日反馈入口，`calcWeekProgress` 计入周日动作完成度。

---

## 4. 边界（明确不做）

- 不改肌群分配（`splitMuscleGroups`）、动作池与进阶规则。
- 不支持修改专项运动日（仍固定周六）。
- 不自动调整本周已生成的计划与打卡。
- 不改反馈表单（`Feedback.tsx`）结构与字段。
- 不新增依赖、`localStorage` key 或修改除 `Profile.trainWeekdays` 之外的任何数据结构。

---

## 5. UI 与无障碍要求

- **390 移动端**：7 个星期按钮一行放下，不横向滚动，每个按钮高度 `>= 44px`（`min-h-11`）。
- **1440 桌面端**：引导页和弹层沿用现有宽度，不拉伸。
- **主题与可读性**：选中用主色，未选用边框；支持键盘 Tab / Enter / Space 操作与 `aria-pressed` 朗读；文字不小于 `12px`，纳入 `uiPolish.test.tsx` 可读性扫描清单。

---

## 6. 验收标准与验证步骤

### 6.1 验收标准

1. 选二四六后，本次生成及之后自动跨周、生成下周、反馈预览均排在二四六。
2. 在计划页修改固定训练日后，当前周次、`weekPlan`、本周的课和打卡均不变，且写明「从 M月d日 那周开始生效，本周不变」。
3. 选周日时，周日排力量课（不被复盘日覆盖），今日页反馈入口仍在，`calcWeekProgress` 计入周日。
4. 有专项运动时周六不可选且显示运动名称，每周至少保留 1 个休息日；无运动切有运动自动去周六、超 5 天再去周日并提示。
5. `trainWeekdays` 缺失、非数组或字段损坏时安全回到原 `trainDaysPerWeek` 规则，页面不崩溃。
6. 周中修改固定训练日后，`diffFeedbackAdjustment` 不把日期变化误报为上周反馈调整。

### 6.2 验证步骤

1. **旧行为锁定 + 红灯先行（`test:` 提交必须在 `feat:` 之前）**：
   - 先在 `app/src/test/planEngine.test.ts` 锁定无 `trainWeekdays` 时 2–6 天 × 有/无运动的排课日期和肌群结果。
   - 再写失败测试：`resolveTrainWeekdays` 全边界（二四六、周末两天、含周日、6 天、有运动含周六剔除 5、重复值、越界/小数/非数组、少于 2 天、超上限）、连续两周日期不变、`copyWeekPlanFromProfile` 不变、周中改固定日后 `diffFeedbackAdjustment` 不误报、周日有课时 `calcWeekProgress` 与 `getFeedbackEntryState` 正常、`sanitizeRemoteUserData` 新字段往返与旧/损坏字段兜底；以及 `TrainWeekdaysPicker` / `Onboarding` / `WeeklyPlan` 组件测试。
2. **实现（`feat:`）**：
   - 完成 `types/index.ts`、`planEngine.ts`、`trainWeekdays.ts`、`TrainWeekdaysPicker.tsx`、`Onboarding.tsx`、`WeeklyPlan.tsx`、`Home.tsx` 与 `uiPolish.test.tsx` 扫描清单更新。
3. **E2E 与视觉验收（`test:` / `docs:`）**：
   - 新增 `@smoke`：引导时选二四六确认计划日期 → 刷新后在计划页改为一三五确认本周不变 → 应用下周后确认日期已变。
   - 新增 `@offline`：断网修改固定训练日 → 刷新仍在 → 恢复网络后云端 `profile` 含新值。
   - 新增 `@visual`：引导选择、计划页弹层、有运动时周六不可选，390 / 1440 × 深浅色截图存 `docs/e2e-screenshots/2026-12-22-train-weekdays/`，并校验 390 下 7 按钮一行放下且高度 `>= 44px`、无横向滚动。
4. **本地全量门禁与 L 级独立流程（`app/` 目录）**：
   - 跑通 `npm run lint`、`npm run test:types`、`npm run test`、`npm run build`、`npm run test:e2e`、`npm run test:offline`、`npm run test:visual`（跑完后 `git checkout -- docs/e2e-screenshots/` 还原无关既有截图）。
   - 独立测试代理补测、执行变异验证与全量端到端；独立高档审阅代理做 Standards + Spec 双轴审阅（P0/P1 清零）。

---

## 7. 已确认决策

1. **计划文档与截图目录命名**：沿用任务清单约定的 `docs/2026-12-22-train-weekdays-plan.md` 与 `docs/e2e-screenshots/2026-12-22-train-weekdays/`。
2. **390px 窄屏 7 按钮展示**：优先显示两字「周一」…「周日」（`px-0.5 text-xs` 一行 7 列不换行，若窄容器有换行风险可退为「一」…「日」并保留完整 `aria-label="周一"`）。
3. **执行分工**：L 级流程，研发使用 Flash 档子代理实现，独立测试代理补测与变异验证，高档审阅代理做双轴审阅，CI 全绿后合并。

---

## 8. 验收回填（PR #83）

- **PR 与合入**：PR [#83](https://github.com/Craftr-X/fitnessWeb/pull/83)（合入 `main` 提交 `04d6f3c`，2026-12-26）。
- **提交顺序**（旧行为锁定与红灯 `test:` 均在 `feat:` 之前）：
  1. `58795f3` — `docs: 新增任务 7（固定每周训练日）方案文档`
  2. `33cba1e` — `test: 锁定无 trainWeekdays 时旧版排课日期与肌群行为`（改动前 85/85 通过）
  3. `2fd51e1` — `test: 新增固定每周训练日红灯单测与组件测试`（7/10 文件 / 16 例按预期红灯）
  4. `d669077` — `feat: 实现固定每周训练日引擎、选择器与引导/计划页联动`
  5. `8f995d8` — `test: 新增固定每周训练日 E2E 冒烟、离线与视觉用例`
  6. `7904ab4` — `docs: 留档固定每周训练日视觉验收截图`
- **验收实跑结果（`app/` 目录，均在最终编辑后通过）**：
  - `npm run lint`：通过（0 error）
  - `npm run test:types`：通过（0 error）
  - `npm run test`：**58 个测试文件 / 743 例全部通过**（较基线 715 例净增 +28 例：`trainWeekdays` 5 例、`TrainWeekdaysPicker` 4 例、`weeklyPlan.trainWeekdays` 2 例、`planEngine` +9 例、`onboarding` +2 例、`planDiff` +1 例、`workout` +1 例、`sync` +1 例、`home` +1 例，以及旧行为锁定 +2 例）
  - `npm run build`：通过（`tsc -b && vite build`，`built in 4.04s`）
  - `npm run test:e2e`（`@smoke`）：**10/10 通过**（含 `e2e/train-weekdays.spec.ts`）
  - `npm run test:offline`（`@offline`）：**6/6 通过**（含 `e2e/offline-write.spec.ts` 新增断网改固定训练日用例）
  - `npx playwright test e2e/visual-train-weekdays.spec.ts`（`@visual`）：**1/1 通过**（校验 390×844 下 7 按钮同一行不换行、高度 `>= 44px`、无横向溢出；12 张深浅色截图留档 `docs/e2e-screenshots/2026-12-22-train-weekdays/`，无无关截图变动）
- **偏离项（如实标注）**：
  - 本任务按 L 级建档，但由研发代理完成开发与自测后直接由用户合入 PR #83，**未单独执行**独立测试代理补测 / 变异验证，也**未单独执行**独立高档审阅代理双轴审阅。
  - 端到端与视觉验证基于本地 Chromium + mock Supabase 后端，未在真机或真实后端环境点检。
