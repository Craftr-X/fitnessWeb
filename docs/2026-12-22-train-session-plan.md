# 训练页：逐组记录（任务 1）

- 级别：L（视觉）。不动数据层。
- 分支：`feat/train-session`
- 状态：已完成，PR [#77](https://github.com/Craftr-X/fitnessWeb/pull/77)（2026-12-22），待合并
- 所属轮次目标：打开 App 后两次点击内开始练今天这节课，练完当场看到比上次强在哪。

## 1. 目标

用户从今日页进入 `#/train/:dayIdx`（0 = 周一），按顺序逐组完成当天的课，最后看到小结。

现在的问题：训练挤在计划页折叠卡里，要做完所有组再开弹窗补填；记组只自动勾选记组动作，热身和拉伸要另外打勾，认真练完的人完成度也可能只有 60%。

## 2. 改动点

### 2.1 路由与外壳（`app/src/pages/Home.tsx`）

- 路径首段为 `train` 时渲染 `TrainSession`，隐藏页头和 Tabs；保留云端读取失败 / 待同步横幅和 `RestTimer`。`Home` 不能卸载。
- `dayIdx` 不是 0–6 的整数，或当天 `type === 'rest'`：`replace` 到 `/today`。
- 训练日的「开始今日训练」（含紧凑卡「去训练」）进入 `/train/<今天>`；休息日行为不变。

### 2.2 训练页（新增 `app/src/sections/TrainSession.tsx`）

**步骤**：每个动作一步。`parseSetTarget` 有值的是记组步骤，其余（热身、拉伸、专项运动）是单击完成步骤。

**进入时停在哪一步**：优先「未打卡、当天已有记录但未达目标组数」的步骤，否则第一个未打卡步骤。可从动作列表跳转。

**记组步骤**：

- 每次只填当前组。预填顺序：今天上一组 > 上次训练的同序号组（没有则取上次最后一组）> 空。
- 负重：重量和次数都 > 0。自重：只填次数。时间类：只填秒数。后两者 `weightKg` 存 `null`，旧记录里的重量也要剥离。
- 「完成第 N 组」立即写入当天已完成的全部组，不等整个动作做完。
- 未达目标组数时启动休息计时：`weightGoal === 'lose'` 45 秒，其余 75 秒。
- 达到目标组数时自动打卡并进入下一个未打卡步骤。已打卡的不重复打卡、不重复加 `activity`。
- 已完成的组可点开修改或删除；删到 0 组时移除当天记录，但不自动取消打卡。
- 提供「加一组」「跳过」「不记录，直接完成」。
- 可折叠区「这个动作的记录」：`SetLogMiniTrend` + 本周容量 / 重量 / 1RM；自重和时间类显示总量 / 单组最佳。

**跳过**：不打卡，去下一个未打卡步骤（到末尾后从头找）；没有其他未打卡步骤时，打开「提前结束」确认。

**新纪录提示**：基线是训练日期之前的历史最大重量。基线为 0（首次练）不提示；同一场内只有再次刷新时才提示，避免首次训练逐组加重时误报。

**日期**：进入训练页时固定当天日期，记录和 `activity` 都用它，跨零点不拆成两天。

**小结**：全部打卡，或确认「提前结束」后显示。内容：完成动作数、总组数、总容量、新纪录、每个记组动作与上次的对比。主按钮「回到今日」用 `replace`。当天已全部打卡时，再次进入直接显示小结，可返回修改记录。

**下周的课**：`weekPlan.startDate` 晚于今天时，顶部提示「这是下周的课，记录会算在今天」。

### 2.3 休息计时（`app/src/components/RestTimer.tsx`）

增加可选的 `raised` 属性，训练页使用，避开底部主按钮。默认位置、`z-40`、safe-area 不变。进入小结时停止计时。

### 2.4 纯函数（新增 `app/src/lib/workout.ts`）

以下签名是三个子会话之间的约定，要改须先回报 PM。

```ts
export interface WorkoutStep {
  index: number               // 在 day.exercises 中的序号
  exercise: Exercise
  kind: 'sets' | 'single'
  target: SetTarget | null    // kind='sets' 时有值
  loadType: LoadType | null   // kind='sets' 时有值
  checked: boolean
  loggedSets: WorkoutSet[]    // 训练日期当天已记录的组；single 恒为 []
}

export function checkKey(week: number, dayIdx: number, exIdx: number): string
export function buildWorkoutSteps(plan: WeekPlan, dayIdx: number, checks: CheckMap, logs: ExerciseLogMap, date: string): WorkoutStep[]
/** 进入时的步骤；全部打卡返回 null */
export function initialStepIndex(steps: WorkoutStep[]): number | null
/** from 之后的下一个未打卡步骤，到末尾后从头找，不含 from；没有返回 null */
export function nextOpenStepIndex(steps: WorkoutStep[], from: number): number | null
/** 当前组预填；无来源时两个字段都是 null */
export function prefillSet(logs: ExerciseLogMap, name: string, date: string, loadType: LoadType, setIndex: number): WorkoutSet
/** 返回错误文案；通过返回 null */
export function validateSet(set: WorkoutSet, loadType: LoadType): string | null
export function appendSet(logs: ExerciseLogMap, name: string, date: string, week: number, set: WorkoutSet, loadType: LoadType): ExerciseLogMap
export function updateSetAt(logs: ExerciseLogMap, name: string, date: string, index: number, set: WorkoutSet, loadType: LoadType): ExerciseLogMap
/** 删到 0 组时移除当天记录 */
export function removeSetAt(logs: ExerciseLogMap, name: string, date: string, index: number): ExerciseLogMap
/** 打卡；changed=false 表示原本已打卡，调用方不得再加 activity */
export function markChecked(checks: CheckMap, key: string): { checks: CheckMap; changed: boolean }
export function restSeconds(goal: WeightGoal | undefined): number
/** 加入 weightKg 之前判断是否刷新纪录，规则见 2.2 */
export function isSessionPr(records: ExerciseLogRecord[], date: string, weightKg: number | null): boolean

export interface ExerciseSummary {
  name: string
  loadType: LoadType
  sets: WorkoutSet[]
  /** 负重=最大重量 kg；自重=单组最多次数；时间类=单组最长秒数 */
  best: number
  /** 上一次训练的同口径数值；没有历史为 null */
  previousBest: number | null
  isPr: boolean
}
export interface WorkoutSummary {
  doneCount: number
  totalCount: number
  setCount: number
  volumeKg: number            // 只计负重动作
  exercises: ExerciseSummary[] // 只含当天有记录的记组动作
}
export function summarizeWorkout(steps: WorkoutStep[], logs: ExerciseLogMap, date: string): WorkoutSummary
```

复用 `store.ts` 的 `parseSetTarget`、`inferLoadType`、`upsertExerciseLog`、`removeExerciseLog`、`getLogForDate`、`getLastLogBefore` 和 `setLogTrend.ts`，不重写同类逻辑。全部函数不修改入参。

1a 完成后确认的口径：

- 新纪录只算负重动作；`previousBest` 只看最近一次训练，不再往前找。
- `setIndex` 从 0 开始。
- `loggedSets` 和小结的 `sets` 按原样返回，界面按 `loadType` 决定是否显示重量。
- 调用 `appendSet` / `updateSetAt` 前必须先过 `validateSet`；`isSessionPr` 传写入本组之前的记录。
- 同一天同名动作共用一份记录，小结只汇总一次。

### 2.5 UI

- 「完成第 N 组」忽略双击的第二下（`event.detail > 1`），避免误记一组。

- 390：顶部为退出、课名、进度；中部为动作名、目标、示范按钮、上次成绩、组列表；底部固定唯一的实心主按钮。当前动作、组列表、主按钮同屏。
- 重量和次数字号 ≥ 24px（`tabular-nums`），触控高度 ≥ 44px，文字不小于 12px。
- 1440：左 320px 吸顶动作列表，右侧内容最宽 640px。
- 卡片用主题变量，不用渐变。主色 = 当前，绿 = 完成，琥珀 = 提醒，红 = 删除。
- 没有历史时提示「选一个能标准做完、还剩 2–3 次余力的重量」（仅负重动作）。
- 「提前结束」和删除某组需要二次确认。

## 3. 边界（明确不做）

- 不删计划页现有记组入口（任务 3 处理），不改今日页布局（任务 2 处理）。
- 不做建议重量、训练总时长、训练中换动作。
- 不新增依赖或 localStorage key；不改 `store.ts` 的 `CloudState` / `useCloudStorage`、`sync.ts`、`schema.sql`、RLS。
- 不借机拆 `Home.tsx` / `WeeklyPlan.tsx`。

## 4. 验收标准

1. 完成一组后刷新，该组仍在，并停在同一动作。
2. 做满目标组数自动打卡；热身、拉伸各点一次即完成。
3. 一个 5 项的力量日全部完成后，当天计入 5/5。
4. 重复完成或修改已打卡动作，`activity` 不重复增加。
5. 计时器不遮挡主按钮；减脂用户默认 45 秒，其余 75 秒。
6. 断网记录后刷新不丢，恢复网络后同步到云端。
7. 首次练某动作时逐组加重，不误报新纪录。
8. 非法地址和休息日地址回到今日页。

验证步骤：

- 单测：`workout.ts` 全部函数；`TrainSession` 逐组写入、恢复、自动打卡、`activity`、三种负荷校验、小结；`Home` 路由。
- `@smoke`：引导选哑铃 → `#/train/0` → 完成一组 → 刷新仍在。
- `@offline`：断网完成一组 → 刷新仍在 → 恢复后同步。
- `@visual`：训练中、小结两态，390 / 1440 × 深浅色，存 `docs/e2e-screenshots/2026-12-22-train-session/`。
- `lint`、`test:types`、`test`、`build`、`test:e2e`、`test:offline` 全绿。

附带修复：`accountSwitch.test.tsx` 首条用例在全量并行时偶发超时。单独跑也要约 0.9 秒，接近 `findByText` 默认的 1 秒上限。只改测试，单独提交，不改产品代码。

## 5. 分工

| 子任务 | 内容 | 执行者 |
|---|---|---|
| 1a | `lib/workout.ts` + 单测 | 研发子会话 |
| 1b | `TrainSession`、`Home` 路由、`RestTimer` + 组件测试 | 研发子会话 |
| 1c | e2e、截图、补测、变异验证 | 独立测试子会话 |
| 审阅 | 按 `AGENTS.md` §3 双轴 | 未参与实现的子会话 |

## 6. 验收结果

- **PR**：[#77](https://github.com/Craftr-X/fitnessWeb/pull/77)（分支 `feat/train-session` → `main`）

### §4 验收标准逐条结果

1. **完成一组后刷新，该组仍在，并停在同一动作**：通过（`trainSession.test.tsx` 半完成恢复用例；`@smoke` `e2e/train-session.spec.ts` 完成「哑铃卧推」第 1 组并等待同步落盘后刷新，停在同动作第 2 组且预填第 1 组数据）。
2. **做满目标组数自动打卡；热身、拉伸各点一次即完成**：通过（`workout.test.ts` + `trainSession.test.tsx` 全链路用例 + `@smoke` `e2e/train-session.spec.ts`）。
3. **一个 5 项的力量日全部完成后，当天计入 5/5**：通过（`trainSession.test.tsx` 5 项完成后 `checks=5`、`activity=+5`；`@smoke` `e2e/train-session.spec.ts` 校验云端与刷新后均为 `5`；小结 4 张截图均显示 `5/5`）。
4. **重复完成或修改已打卡动作，`activity` 不重复增加**：通过（`workout.test.ts` `markChecked` + `trainSession.test.tsx`「已打卡动作再加组或改组，activity 不变」）。
5. **计时器不遮挡主按钮；减脂用户默认 45 秒，其余 75 秒**：通过（`workout.test.ts` `restSeconds`；`restTimer.test.tsx` `raised` 定位与 `stop()`；`trainSession.test.tsx` 与 `home.test.tsx` 验证进入小结停止并隐藏计时器；`visual-train-session.spec.ts` 校验无遮挡并生成 8 张截图）。
6. **断网记录后刷新不丢，恢复网络后同步到云端**：通过（`@offline` `e2e/train-session.spec.ts`「断网完成一组 → 刷新仍在 → 恢复网络后云端有该组」，且全套 5 条离线用例全过）。
7. **首次练某动作时逐组加重，不误报新纪录**：通过（`workout.test.ts` `isSessionPr` + `trainSession.test.tsx`「首次训练逐组加重不提示新纪录，超过历史才提示」「同一天再次刷新纪录才再次提示…」）。
8. **非法地址和休息日地址回到今日页**：通过（`home.test.tsx` 覆盖 `/train/9`、`/train/abc`、`/train/-1`、`/train/0/extra`、休息日 `/train/1` 以及空训练日 `exercises: []`，均自动 `replace` 回 `/today`）。

### 命令与用例统计

- `npm run lint`：通过（0 报错）
- `npm run test:types`：通过（0 报错）
- `npm run test`：连续运行 3 次全部通过，每次 **49 个测试文件 / 576 条用例**（含 `workout.test.ts` 47 条、`trainSession.test.tsx` 26 条、`home.test.tsx` 8 条、`restTimer.test.tsx` 4 条、`accountSwitch.test.tsx` 3 条）
- `npm run build`：通过（3482 个模块，产物构建完成）
- `npm run test:e2e`（`@smoke`）：**8 条通过**
- `npm run test:offline`（`@offline`）：**5 条通过**
- `npx playwright test --grep-invert "@visual"`：**13 条通过**
- `@visual`（`e2e/visual-train-session.spec.ts`）：**1 条通过**；390 / 1440 × 深浅色训练中与小结共 8 张截图留档于 `docs/e2e-screenshots/2026-12-22-train-session/`

### 变异验证结果

8 项变异（预填顺序、重复计入 activity、减脂休息时长、首练误报纪录、达标自动打卡、删到 0 组移除记录、双击保护、固定训练日期）逐项执行，相关测试均失败，随后已还原产品代码。各变异对应的具体用例未留档。

### 审阅裁定

- 独立双轴审阅通过，**P0 / P1：无**。
- 已修 3 项小问题（`3a447b3` + `117e370`）：
  1. `TrainSession` 提前练下周课时，「这个动作的记录」统计起点改从 `sessionDate` 起算，其余情况仍从 `weekPlan.startDate` 起算。
  2. `Home` 的 `isValidTrain` 增加 `exercises.length > 0`，当天无动作时回到 `/today`。
  3. `TrainSession` 已打卡动作处于加组输入态时隐藏「加一组」、只留「取消加组」，取消后重新显示。
- 裁定不改：
  1. `nextOpenStepIndex` 负数校验（现有调用入口均传有效索引，不会触发）。
  2. 截图用例 `afterEach` 复位（`beforeEach` 已重置 mock 后端状态）。
  3. 加组后动作列表的目标组数显示（仅在当前动作主区体现差异，不改列表展示）。

### 偏离项与未做项

- **未做真机实测**：全部端到端与视觉检查均在本地 Chromium + mock Supabase 后端完成，未在真实移动设备或真后端上做人工点检。
- **测试超时修复偏离**：全量并行时出现过测试超时，已通过预加载和放宽单文件超时修稳，没有改断言（含 `accountSwitch.test.tsx` `beforeAll` 预加载 `Home`、`home.test.tsx` `beforeAll` 预加载 `Onboarding`/`Overview`/`WeeklyPlan`/`TrainSession`，以及 `trainSession.test.tsx` 设 `vi.setConfig({ testTimeout: 15_000 })`）。
- **实现补充**：按实际交互审查补充了「进入小结（含全部完成、提前结束、查看小结）时调用 `RestTimerHandle.stop()` 停止并隐藏计时器，返回修改不自动恢复」与「空训练日跳转拦截」；上述补充已写入本方案 §2.3 与对应测试。
