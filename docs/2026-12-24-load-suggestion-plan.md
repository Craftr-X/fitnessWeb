# 按实际记录建议重量（任务 5）

- **级别**：M（非视觉大改，不动数据层）。
- **分支**：`feat/load-suggestion`（从最新 `main` 切出）
- **前置**：任务 1（`#/train/:dayIdx`、`TrainSession.tsx`、`lib/workout.ts`，PR [#77](https://github.com/Craftr-X/fitnessWeb/pull/77)）已合入 `main`；不依赖任务 3。
- **状态**：已实现待合并（分支 `feat/load-suggestion`，PR [#80](https://github.com/Craftr-X/fitnessWeb/pull/80)）；独立双轴审阅 P0 / P1 / P2 清零（2026-12-24）。

---

## 1. 目标

用户在训练页开始每个负重动作前，直接看到「今天建议用多重」与原因，重量/次数输入框已按建议自动预填，且可随时手动修改并按实际完成值保存。

解决当前痛点：
- 仅显示「上次：20kg×12 · 3组」时，用户不知道今天该加重、保持还是减重；
- 隔久了或上周偏累时容易盲目加重；连续两次未达下限时缺少减档提醒。

---

## 2. 改动点

### 2.1 纯函数规则模块（新增 `app/src/lib/loadSuggestion.ts`）

不修改任何入参。先导出辅助判定函数 `shouldHoldProgression` 与主函数 `suggestLoad`：

1. **暂缓加重判定 `shouldHoldProgression(feedbacks, weekPlan)`**：
   - 当 `weekPlan.week <= 1` 时返回 `false`。
   - 用 `findWeekFeedback(feedbacks, weekPlan.week - 1, weekPlan.cycleId)` 查找同 `cycleId` 的上周反馈；无上周反馈时返回 `false`。
   - 满足以下任一项即返回 `true`：
     - `fb.difficulty >= 4`
     - `fb.completion < 60`
     - `fb.sleep === '<6'`

2. **重量建议 `suggestLoad(input)`**：
   - **输入**：`records: ExerciseLogRecord[]`、`target: SetTarget | null`（或 `targetCount` + `repsHint`）、`loadType: LoadType`、`today: string`（`yyyy-MM-dd`）、`holdBack: boolean`。
   - **输出** `LoadSuggestion | null`：
     ```ts
     export type LoadSuggestionAction = 'increase' | 'hold' | 'decrease'

     export interface LoadSuggestion {
       action: LoadSuggestionAction
       weightKg: number
       minReps: number
       maxReps: number
       reason: string
     }
     ```
   - **规则顺序（命中即停）**：
     - **0. 负荷过滤**：仅处理 `loadType === 'weighted'`；`bodyweight` / `timed` 一律返回 `null`。
     - **1. 解析次数区间**：从 `repsHint`（如 `"8-12 次"`、`"每侧 10-12 次"`）匹配 `(\d+)\s*[-–—~]\s*(\d+)` 得到 `minReps` 和 `maxReps`（需满足 `minReps > 0 && maxReps >= minReps`）；解析失败（如单值 `"12 次"`、`"力竭"`）或 `!target` / `target.count <= 0` 返回 `null`。
     - **2. 提取今日之前的有效负重历史**：仅保留 `r.date < today` 且 `sessionMaxWeight(r.sets) != null` 的记录（排除当天记录、`today` 之后记录及纯空/无重量记录），按 `date` 升序排列。若无记录则返回 `null`。
       - 最近一次记录 `last1`，其工作重量 `W = sessionMaxWeight(last1.sets)!`。
       - 倒数第二次记录 `last2`（若存在），其工作重量 `W2 = sessionMaxWeight(last2.sets)!`。
     - **3. 档位与取整**：
       - 一档增量 `step = W >= 20 ? 2.5 : 1`；
       - `round2(n) = Math.round(n * 100) / 100`；
       - 加档：`Math.max(1, round2(W + step))`；
       - 减档：`Math.min(W, Math.max(1, round2(W - step)))`（结果不得低于 `1 kg`，且不得因减档高于 `W`）。
     - **4. 按以下顺序判定**：
       - **a. 间隔 ≥ 14 天**：用 `parseLocalDate` 计算 `today` 与 `last1.date` 的日历天数差 `daysGap >= 14`（合法日期前提下）→ `action: 'hold'`, `weightKg: W`, `reason: '隔了一段时间，先用上次重量找回状态'`。
       - **b. 连续两次同重量低于下限**：`last2` 存在、`W2 === W`，且 `last1` 和 `last2` 各自都存在至少一组 `s.weightKg === W && s.reps != null && s.reps < minReps` → `action: 'decrease'`, `weightKg: 减档(W)`, `reason: '连续两次没做到下限'`。
       - **c. 上次全部目标组达到上限**：在 `last1.sets` 中，`s.weightKg === W` 的组数 `>= target.count`，且这些重量为 `W` 的组全部满足 `(s.reps ?? 0) >= maxReps`：
         - 若 `holdBack === true` → `action: 'hold'`, `weightKg: W`, `reason: '上周偏累，本周先稳住'`；
         - 否则 → `action: 'increase'`, `weightKg: 加档(W)`, `reason: '上次每组都做到了上限'`。
       - **d. 其他**：`action: 'hold'`, `weightKg: W`, `reason: \`先把每组做到 \${maxReps} 次再加重\``。

### 2.2 预填优先级调整（`app/src/lib/workout.ts` 与 `app/src/sections/TrainSession.tsx`）

- 保持现有 `prefillSet` 签名不变（兼容既有 `workout.test.ts` 用例），在 `workout.ts` 新增可选第 6 参 `suggestion?: LoadSuggestion | null`（或新增 `prefillSetWithSuggestion` 供 `TrainSession` 调用）。
- 预填顺序严格为：**今天上一组 > 建议重量 > 上次记录 > 空**：
  1. 若今天已有记录（`todaySets.length > 0`），沿用今天上一组（`todaySets[Math.min(setIndex, todaySets.length) - 1]`）；
  2. 否则若 `suggestion` 有值（仅 `weighted`）：
     - `weightKg = suggestion.weightKg`；
     - `reps`：当 `suggestion.action === 'increase'` 时预填下限 `suggestion.minReps`；其余（`hold` / `decrease`）预填上次记录同序号组（无则末组）的 `reps`；
  3. 否则回退到原 `prefillSet`（上次记录 > `{ weightKg: null, reps: null }`）。

### 2.3 训练页与传参（`app/src/sections/TrainSession.tsx`、`app/src/pages/Home.tsx`）

1. **`Home.tsx`**：向 `<TrainSession>` 传入 `feedbacks={feedbacks}`。
2. **`TrainSession.tsx`**：
   - `Props` 新增可选 `feedbacks?: WeekFeedback[]`（默认 `[]`，兼容既有 `trainSession.test.tsx` 调用）。
   - 在动作标题与目标下方（`目标 X 组 × ...` 之下）展示普通文字提示（不新增卡片、不用红绿评价色、不弹窗，字号 `>= 12px` 符合 `uiPolish` 可读性约定，390 与 1440 内容一致）：
     - 当 `step.kind === 'sets' && loadType === 'weighted'`：
       - 若 `suggestion` 存在：
         - 第 1 行：`建议 ${suggestion.weightKg} kg · ${suggestion.reason}`
         - 第 2 行（仅当 `suggestion.action === 'increase' || suggestion.action === 'decrease'`）：`没有这个重量就用最近的一档`
       - 若 `!suggestion && !lastRec && step.loggedSets.length === 0`（无历史且无当天记录）：
         - 显示：`选一个能标准做完、还剩 2–3 次余力的重量`（改为普通文字样式并避免与下方重复出现两条相同提示）。
     - 自重（`bodyweight`）与时间类（`timed`）不显示重量建议或选重提示。

### 2.4 已知取舍（明确接受）

- 计划引擎会随周数提高次数目标，因此加重可能晚一两次出现。这是预期行为，**不要为此修改 `planEngine.ts`**。

---

## 3. 边界（明确不做）

- 不改 `planEngine.ts`、计划页（`WeeklyPlan.tsx`）、数据结构（`types/index.ts` 不新增字段）。
- 不保存建议值到云端或本地。
- 不做自重 / 时间类次数建议、RPE、1RM 百分比。
- 不新增依赖或 `localStorage` key；不碰 `store.ts` 的 `CloudState` / `useCloudStorage`、`sync.ts`、`app/supabase/schema.sql`、RLS。

---

## 4. 验收标准与验证步骤

### 4.1 验收标准

1. 上次重量为 `W` 的组数达到目标组数且每组均达次数上限（非暂缓）时，建议加一档，次数预填下限，显示「没有这个重量就用最近的一档」。
2. 连续两次同重量均存在低于下限的组时，建议减一档，显示「没有这个重量就用最近的一档」。
3. 距上次 `≥ 14` 天或同 `cycleId` 上周反馈满足 `difficulty >= 4` / `completion < 60` / `sleep === '<6'` 时，不建议加重并给出对应理由。
4. 其余情况保持 `W`，提示「先把每组做到 X 次再加重」，预填上次次数；有今天上一组时优先预填今天上一组。
5. 用户可随时修改预填的重量/次数，保存入 `setLogs` 的必须是用户实际输入值。
6. 自重、时间类动作不显示重量建议；无历史负重动作显示「选一个能标准做完、还剩 2–3 次余力的重量」。

### 4.2 验证步骤

1. **红灯先行（`test:` 提交排在 `feat:` 之前）**：
   - 新建 `app/src/test/loadSuggestion.test.ts`：覆盖全部 5 个分支与优先级（14 天覆盖减重与加重；减重覆盖加重；暂缓覆盖加重）、13 天 vs 14 天边界、19 kg vs 20 kg 档位边界、1 kg 下限与 `W < 1kg` 减档不高于 `W`、目标组数变化（少于目标组数不加重）、当天记录不参与判断、无上周反馈与跨 `cycleId` 反馈隔离、解析失败（单值/无区间/无目标）、非负重动作返回 `null`、预填优先级（今天上一组 > 建议 > 上次 > 空，加重填下限 vs 保持/减重填上次次数）。
   - 在 `app/src/test/trainSession.test.tsx` 补组件红灯测试：建议文案与「没有这个重量就用最近的一档」展示、预填顺序、用户修改后保存实际值、自重/计时动作不显示建议、无历史显示选重提示、传入 `feedbacks` 触发暂缓加重。
2. **实现（`feat:`）**：
   - 实现 `app/src/lib/loadSuggestion.ts`，更新 `workout.ts`、`TrainSession.tsx`、`Home.tsx`。
3. **视觉留档（`@visual`）**：
   - 新增 `app/e2e/visual-load-suggestion.spec.ts`：覆盖 **有建议、无历史** 两态 × `390 / 1440` × `深色 / 浅色`（共 8 张截图），存 `docs/e2e-screenshots/2026-12-24-load-suggestion/`，并检查无横向溢出。
4. **本地门禁（`app/` 目录执行）**：
   - `npm run lint`（0 error）
   - `npm run test:types`（0 error）
   - `npm run test`（全量通过）
   - `npm run build`（通过）
   - `npm run test:e2e`（`@smoke` 全绿）
   - `npm run test:visual`（跑完后核对 `git status`，`git checkout` 还原无关既有截图，只保留 `docs/e2e-screenshots/2026-12-24-load-suggestion/`；注意若改动 `TrainSession.tsx` 导致 `2026-12-22-train-session/` 仅有无历史提示样式微调，需核对后再决定是否还原或同步说明）

---

## 5. 分工规划（M 级流程）

| 阶段 | 执行者 | 内容 |
|---|---|---|
| 方案定稿 | PM | 本方案文档（`docs/2026-12-24-load-suggestion-plan.md`） |
| 研发实现 | ZCode `glm-5.3-flash` | 先写红灯测试（`test:`）→ 实现纯函数与界面接入（`feat:`）→ 补 `@visual` → 本地全量门禁 |
| 独立审阅 | ZCode `glm-5.4`（新会话，未参与实现）或 PM | 仅读本方案与 `git diff main...feat/load-suggestion`，按 `AGENTS.md` §3 双轴审阅，P0/P1 清零 |
| 合并与收尾 | 用户合并 → PM/研发按 §6 回填 | CI 全绿后用户合并，回填本方案 PR 号与验收结果并更新 `README.md` |

---

## 6. 验收结果回填（2026-12-24）

- **提交顺序**：`docs:`（方案）→ `test:`（红灯，已确认失败）→ `feat:`（实现）→ `test:`（视觉用例）→ `docs:`（截图留档）→ `test:`（审阅 P3 修复）→ `docs:`（收尾回填）。
- **审阅裁定**：P0 = 0，P1 = 0，P2 = 0，P3 = 5。P3-2（W<1kg 减档断言改精确 `toBe(0.5)`）与 P3-3（减档边界用例标题对齐实际语义）已修；P3-4 / P3-5 裁定保留；P3-1 说明：`feat:` 提交 ec0d32e 中同步修正了 `loadSuggestion.test.ts` 原红灯用例对 W = `sessionMaxWeight` 的错误预期（W 取单场最大重量，实现与方案一致）。
- **本地门禁实跑（`app/` 目录）**：`npm run lint` 0 error；`npm run test:types` 0 error；`npm run test` **51 个文件 / 655 例全过**（较 #79 后的 `main` 净增 49 例：`loadSuggestion` 44 例 + 训练页组件 5 例）；`npm run build` 通过；`npm run test:e2e`（`@smoke`）8/8；`npm run test:visual`（`@visual`）12/12。跑完后已核对 `git status`，无关既有截图全部 `git checkout` 还原，仅保留本任务 8 张新增截图（`2026-12-22-train-session/train-summary-*` 的差异经逐张比对确认为运行日期文本，属必然噪声，已还原）。
- **偏离项**：无功能性偏离。两条既有用例按新口径更新——`trainSession.test.tsx`「完成一组后…预填」的重量预填从上次同序号组改为建议保持值（方案 §2.2 预填优先级的预期行为变化，次数仍取上次同序号）；`loadSuggestion.test.ts`「重量为 W 的组数才计入目标组数」修正的是测试自身的错误预期（W = 单场最大重量），非实现改动。
- **PR**：[#80](https://github.com/Craftr-X/fitnessWeb/pull/80)（CI 全绿后由用户合并；合并状态回填见 PR 描述）。
