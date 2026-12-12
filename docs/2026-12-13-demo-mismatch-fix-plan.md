# 修复动作示范图文不符与近似替代醒目提示方案

> 日期：2026-12-13  
> 分支：`fix/demo-mismatch-approx-notice`（基于最新 `main` `49bed9e`）

---

## 一、目标与问题背景

1. 用户实测发现 `哑铃三头臂屈伸` 的文字步骤写的是「举哑铃过顶、屈肘下放至脑后」，但弹层视频却在放「绳索下压（近似）」，导致图文严重不符。
2. 逐项排查 [demos.ts](file:///Users/1024/ai-coding-projects/fitnessWeb/app/src/lib/demos.ts) 12 个标有 `（近似）` 的动作并实测 MuscleWiki CDN 返回码后发现：
   - `male-Dumbbells-dumbbell-overhead-tricep-extension-front` / `-side` 真实存在且返回 **`200 OK`**；
   - `male-Bodyweight-diamond-push-ups-front` / `-side` 真实存在且返回 **`200 OK`**。
   - 其余 9 个动作（`毛巾飞鸟`、`绳索飞鸟`、`俯卧 Y-T-W`、`超人式`、`反向雪天使`、`折刀俯卧撑`、`靠墙倒立撑`、`毛巾弯举`、`悬垂举腿`）MuscleWiki 确无独立对应片源，仅在角标写了 `（近似）`，缺少明确警示。

---

## 二、改动点

1. **修正 3 个已查明真实 MuscleWiki `.mp4` 源的动作**（[demos.ts](file:///Users/1024/ai-coding-projects/fitnessWeb/app/src/lib/demos.ts)）：
   - `哑铃三头臂屈伸`、`哑铃颈后臂屈伸`：替换为 `mw('male-Dumbbells-dumbbell-overhead-tricep-extension-front')` / `-side`，移除 `mediaLabels: ['绳索下压（近似）', '侧面']`；
   - `窄距俯卧撑`：替换为 `mw('male-Bodyweight-diamond-push-ups-front')` / `-side`，移除 `mediaLabels: ['俯卧撑（近似）', '侧面']`；
   - 保留 `free-exercise-db` 备用图源并维持全库 73 个动作 100% 双视角视频覆盖。
2. **近似示范增加醒目警示条**（[ExerciseDemoButton.tsx](file:///Users/1024/ai-coding-projects/fitnessWeb/app/src/components/ExerciseDemoButton.tsx)）：
   - 当 `frontLabel.includes('近似') || sideLabel.includes('近似')` 时，在媒体网格上方渲染 WCAG AA 对比度的琥珀色提示条（`role="note"` / `AlertTriangle` 图标）：
     > 「当前视频为同肌群近似替代动作，具体器械与动作轨迹请以下方文字步骤为准。」
3. **补齐回归单测**（[demoMedia.test.tsx](file:///Users/1024/ai-coding-projects/fitnessWeb/app/src/test/demoMedia.test.tsx)）：
   - 断言 `哑铃三头臂屈伸`、`哑铃颈后臂屈伸` 使用 `male-Dumbbells-dumbbell-overhead-tricep-extension-` 视频源且 `mediaLabels` 不含 `近似`、`窄距俯卧撑` 使用 `male-Bodyweight-diamond-push-ups-`；
   - 断言 `ExerciseDemoButton` 在含 `（近似）` 标签时展示近似提示条，标准动作不展示。

---

## 三、边界（明确不做）

- 不改写 9 个确实缺失 MuscleWiki 独立视频动作的中文步骤文案，也不回退为无视频的纯静态图（保持 73 动作全视频覆盖与现有 `mirror:demos` 契约）；
- 不新增 `localStorage` key，不触碰同步与数据结构逻辑；
- 新的 MuscleWiki 视频键（`male-Dumbbells-dumbbell-overhead-tricep-extension-*`、`male-Bodyweight-diamond-push-ups-*`）会在合入后由运维执行 `npm run mirror:demos` 增量同步至 Supabase Storage，在此期间前端自动回退 MuscleWiki 原链正常播放。

---

## 四、验收标准

- `cd app && npm run lint` 0 error
- `cd app && npm run test:types` 0 error
- `cd app && npm run test` 全部通过（同步更新 `README.md` / `TODO.md` 单测数口径）
- `cd app && VITE_SUPABASE_URL=https://placeholder.supabase.co VITE_SUPABASE_ANON_KEY=placeholder npm run build` 通过
- `cd app && npm run test:e2e` 连跑 3 次全部通过
- 实机浏览器截图核对 `哑铃三头臂屈伸` 展示哑铃过顶臂屈伸真实视频且无近似提示条，近似动作（如 `毛巾飞鸟` / `折刀俯卧撑`）展示醒目提示条。
