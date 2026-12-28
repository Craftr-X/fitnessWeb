# 示范视频与动作语义对齐修复

- **级别**：M（仅改示范映射库 `demos.ts` 与单测，不触碰数据层与组件布局样式）。
- **分支**：`fix/align-demo-videos`（从最新 `main` `cdd28c5` 切出）
- **背景**：2026-12-28 全量扫描 `DEMOS`（73 个条目、211 条外链 URL）时，外链均为 2xx（0 断链），但存在 4 处动作与视频严重错配且未标近似、2 处已标近似的动作现已找到精准原片、以及 4 处标签/警示/备用图对齐瑕疵。

---

## 1. 目标

修复 `app/src/lib/demos.ts` 中动作与视频错配、近似警示缺失及备用图/角度标签不一致问题，使动作名、视频、备用图、角度标签与步骤说明全面一致。

---

## 2. 改动点

### 2.1 `app/src/lib/demos.ts`（均已提前实测候选 URL 返回 200 OK）

1. **A 类 4 处错配改用精准原片（均不标近似）**：
   - `上斜俯卧撑`：由 `male-dumbbell-incline-bench-press-*` 改为 `mw('male-Bodyweight-incline-push-up-front')` / `mw('male-Bodyweight-incline-push-up-side')`。
   - `哑铃罗马尼亚硬拉`：由杠铃版改为 `mw('male-Dumbbells-dumbbell-romanian-deadlift-front')` / `mw('male-Dumbbells-dumbbell-romanian-deadlift-side')`。
   - `臀桥`：由杠铃负重版改为 `mw('male-Bodyweight-glute-bridge-front')` / `mw('male-Bodyweight-glute-bridge-side')`。
   - `绳索卷腹`：由自重卷腹改为 `mw('male-Cables-cable-kneeling-crunch-front')` / `mw('male-Cables-cable-kneeling-crunch-side')`。
2. **C 类 2 处近似动作改用更贴合 / 原片视频**：
   - `超人式`：改用 `mw('male-Bodyweight-superman-hold-front')` / `mw('male-Bodyweight-superman-hold-side')`，移除 `mediaLabels: ['反向飞鸟（近似）', '侧面']`（转正）。
   - `绳索飞鸟`（计划中为「绳索飞鸟 / 蝴蝶机」）：改用器械蝴蝶机 `mw('male-Machine-machine-pec-fly-front')` / `mw('male-Machine-machine-pec-fly-side')`，`mediaLabels` 标为 `['蝴蝶机夹胸（近似）', '侧面']`。
3. **B 类 4 处细节与警示补全**：
   - `负重卷腹`：保留自重卷腹视频，补充 `mediaLabels: ['卷腹（近似）', '侧面']` 触发近似警示条。
   - `杠铃/哑铃肩上推举` 与 `肩上推举`：`front` 改用杠铃肩推（`mw('male-Barbell-barbell-overhead-press-front')` + `fed(0, 'Barbell_Shoulder_Press')`），`side` 保留哑铃肩推（`mw('male-Dumbbells-dumbbell-overhead-press-side')` + `fed(1, 'Dumbbell_Shoulder_Press')`），`mediaLabels` 标为 `['杠铃肩推', '哑铃肩推']`。
   - `热身：开合跳`（计划中为「热身：开合跳 + 目标肌群动态拉伸」）：`front` 保留开合跳，`side` 改用肩部环绕（`mw('male-shoulders-stretch-variation-2-side')` + `feda('Shoulder_Circles')` + `fed(1, 'Dynamic_Chest_Stretch')`），`mediaLabels` 标为 `['开合跳', '肩部环绕']`，与第 1–2 条步骤说明一致。
   - `动态热身`：`front` 备用图由 `Ankle_Circles` 对齐为 `feda('Star_Jump'), ...fed(0, 'Arm_Circles')`（与 `mediaLabels[0] = '原地开合跳'` 及主视频一致）。

### 2.2 单测补充（`app/src/test/demoMedia.test.tsx`）

- 补充断言：
  - `上斜俯卧撑`、`哑铃罗马尼亚硬拉`、`臀桥`、`绳索卷腹`、`超人式` 已绑定精准原片视频且无近似标签；
  - `绳索飞鸟` 绑定蝴蝶机视频且保留近似警示，`负重卷腹` 触发近似警示；
  - `杠铃/哑铃肩上推举`、`肩上推举` 与 `热身：开合跳` 的双视角视频与 `mediaLabels` 对齐；
  - `动态热身` 正面备用图包含 `Star_Jump` 且不含 `Ankle_Circles`。

---

## 3. 边界（明确不做）

- 不删除 `DEMOS` 中的 6 个兼容/预留条目（`俯身反向飞鸟`、`俯身侧平举`、`开合跳`、`热身：弹力带`、`热身：肩部环绕`、`肩部拉伸`），保证老用户历史数据与现有测试兼容。
- 不修改 `planEngine.ts` 动作名、`demoGaps.ts`、`ExerciseDemoButton.tsx` 样式或布局（不改变截图需求，无需重跑 `@visual`）。
- 不新增依赖、不新增 `localStorage` key、不触碰数据层（`store.ts`、`sync.ts`、`schema.sql`、RLS）。
- 本次不执行向真实 Supabase Storage 上传的 `npm run mirror:demos`；合入后按实际唯一 `.mp4` 数量同步 `TODO.md` 口径。

---

## 4. 验收标准与验证步骤

### 4.1 验收标准

1. 上述 10 项动作的视频 key、备用图、`mediaLabels` 与文字步骤完全对齐，且不出现错配或未标注的近似视频。
2. `DEMOS` 中全部唯一视频 URL 与 `free-exercise-db` 备用图 URL 在线 HTTP 探测 100% 返回 2xx，`BANNED_MW_VIDEO_KEYS` 命中数为 0，71 个可教学动作全覆盖。
3. `app/` 下 `npm run lint`、`npm run test:types`、`npm run test`、`npm run build`、`npm run test:e2e`、`npm run test:offline` 全通过。

### 4.2 验证步骤

1. **红灯先行（`test:` 提交排在 `fix:` 之前）**：先在 `demoMedia.test.tsx` 写入新断言并实跑确认红灯失败，提交 `test:`。
2. **修复实现（`fix:`）**：修改 `app/src/lib/demos.ts` 并转绿，提交 `fix:`。
3. **快检与外链实测**：运行全量外链 HTTP 检测确认 100% 2xx，并实跑 `lint`、`test:types`、`test`、`build`、`test:e2e`、`test:offline`。
4. **独立审阅（M 级）**：未参与实现的高档审阅代理只读本方案与 `git diff main...fix/align-demo-videos`，按 `AGENTS.md` §3 双轴审阅，P0/P1 清零后提 PR 跑 CI，由用户合并。

---

## 5. 验收结果回填（2026-12-28）

- **分支 / PR**：`fix/align-demo-videos` → PR [#86](https://github.com/Craftr-X/fitnessWeb/pull/86)（已合入 `main`，`d9cb6cf`）。
- **提交顺序**：
  1. `3e0cf63` — `docs: 新增示范视频与动作语义对齐修复方案文档`
  2. `da0711e` — `test: 补充示范视频与动作语义对齐测试`（红灯先行：4 failed / 6 passed）
  3. `20bfe3f` — `fix: 对齐 10 项动作示范视频、角度标签与备用图`
  4. `25d8e11` — `fix: 对齐绳索飞鸟、绳索卷腹等备用图及补充近似注释`（按审阅裁定修复 P2-1/P3-2/P3-3）
  5. `b301dcc` — `test: 强化示范首项视频、双侧禁用与备用图顺序断言`（按审阅裁定修复 P2-2/P3-5）
- **独立审阅裁定（高档审阅代理，Standards + Spec 双轴）**：
  - **P0：0，P1：0，P2：2，P3：5**。
  - P2-1（`绳索飞鸟` 对齐 `Butterfly` 备用图）、P2-2（首项视频/`forbiddenSide`/顺序/`url2` 断言）及 P3-2/P3-3/P3-5 均裁定修复入库；P3-1（`热身：开合跳` 侧位动态画面人工复核提示）与 P3-4（`杠铃/哑铃肩上推举` 与 `肩上推举` 既有重复结构）裁定保留并写进 PR 描述。
- **最终门禁实跑与 CI**：
  - 在线全量外链检测（`audit-demos.mjs`）：**226** 条唯一 URL（101 `.mp4` + 125 `.jpg`）**100% 2xx**，0 黑名单命中，71 个可教学动作全覆盖。
  - 本地（`app/` 目录，最终提交 `b301dcc` 后）：`npm run lint`（0 error）、`npm run test:types`（0 error）、`npm run test`（58 文件 / **750 例**全过）、`npm run build`（通过）、`npm run test:e2e`（10/10 通过）、`npm run test:offline`（6/6 通过）。
  - GitHub Actions CI（run `52249536435`）：`check`（1m23s）与 `e2e`（4m20s）全绿。
- **偏离项**：无（`绳索飞鸟` / `绳索卷腹` / `哑铃罗马尼亚硬拉` / `动态热身` 依审阅建议额外对齐了更精准的 200 OK 备用图）。
