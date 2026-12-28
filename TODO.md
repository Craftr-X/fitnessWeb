# 待办 / 下一步

> 新会话接续：先读 `README.md`「更新日志」，再读本文件。方案细节在 `docs/YYYY-MM-DD-*.md` 与 `AGENTS.md`，这里不重复。
> 核对日期：2026-12-28。基线 `main` 已合入至 PR [#86](https://github.com/Craftr-X/fitnessWeb/pull/86)（任务 1 [#77](https://github.com/Craftr-X/fitnessWeb/pull/77) / 任务 2 [#78](https://github.com/Craftr-X/fitnessWeb/pull/78) / 任务 3 [#79](https://github.com/Craftr-X/fitnessWeb/pull/79) / 任务 5 [#80](https://github.com/Craftr-X/fitnessWeb/pull/80) / 任务 4 [#81](https://github.com/Craftr-X/fitnessWeb/pull/81) / 任务 6 [#82](https://github.com/Craftr-X/fitnessWeb/pull/82) / 任务 7 [#83](https://github.com/Craftr-X/fitnessWeb/pull/83) / `@visual` 日期修复 [#84](https://github.com/Craftr-X/fitnessWeb/pull/84) / 反馈主推复制与微信群 [#85](https://github.com/Craftr-X/fitnessWeb/pull/85) / 示范视频对齐修复 [#86](https://github.com/Craftr-X/fitnessWeb/pull/86)）；训练闭环主线（任务 1–7）已全部合入 `main`（单测 **750** 例 / **58** 个文件）。

---

## 线上待办（配置类，不影响当前正常运行）

- [x] **P0 恢复被暂停的 Supabase 项目** ✅ 2026-12-11 完成（Dashboard Resume + 心跳表 SQL 执行成功 + 本地试跑三个 ✅（心跳 201 insert）+ 分支 dispatch ×2 全绿（update 200×2）；加固已随 PR #70 合入 `main`，Keep-alive 改为每 6 小时真实写入心跳表。原步骤：Resume → 执行 `schema.sql` 末尾心跳表段 → 手动跑 Keep-alive 确认三个 ✅）
- [ ] **P0-3 开启 Cloudflare Turnstile 登录防刷**（代码侧已随 `37ede52` 合入 `main`；未配置 `VITE_TURNSTILE_SITE_KEY` 时自动退化为无感直发，不影响当前线上登录、同步与部署）：
  1. 登录 Cloudflare Dashboard → **Turnstile** → 新增站点，绑定线上域名（如 `craftr-x.github.io`）及可选本地域名（`localhost`、`127.0.0.1`），获取 **Site Key** 与 **Secret Key**。
  2. 登录 Supabase Dashboard → **Authentication → Bot and Abuse Protection** → 开启 **Cloudflare Turnstile** 并填入 **Secret Key**（⚠️ 一旦开启就会强制校验 `captchaToken`，请紧接着完成第 3 步）。
  3. 登录 GitHub 仓库 → **Settings → Secrets and variables → Actions** → 新增 `VITE_TURNSTILE_SITE_KEY`（填入 **Site Key**）并重新触发 `deploy` 工作流；本地如需连线上调试，同步写入 `app/.env.local`。详情见 [DEPLOY.example.md](DEPLOY.example.md#54-%E7%99%BB%E5%BD%95%E9%98%B2%E5%88%B7cloudflare-turnstile%E6%8E%A8%E8%8D%90%E7%94%9F%E4%BA%A7%E5%BC%80%E5%90%AF)。
- [x] **教学视频 Storage 补镜像与 `+faststart` 压缩** ✅ 2026-12-28 完成（本机安装 `ffmpeg 9.1` 后跑通 `npm run mirror:demos`：**101/101** 个 MuscleWiki `.mp4` 均已压缩加 `+faststart` 并写入 `exercise-demos` 桶，原超 5 MB 的 5 个文件压缩至 `0.59–3.96 MB` 且线上 HEAD 均返回 `200`；后续新增视频按同命令补同步即可）：
  - 命令：`SUPABASE_SERVICE_ROLE_KEY=<你的service_role_key> VITE_SUPABASE_URL=<你的supabase_url> npm run mirror:demos`

---

## 当前状态

- **主线进展**：任务 1「训练页逐组记录」（PR [#77](https://github.com/Craftr-X/fitnessWeb/pull/77)）、任务 2「重排今日页」（PR [#78](https://github.com/Craftr-X/fitnessWeb/pull/78)）、任务 3「计划页改为看和调」（PR [#79](https://github.com/Craftr-X/fitnessWeb/pull/79)）、任务 5「按实际记录建议重量」（PR [#80](https://github.com/Craftr-X/fitnessWeb/pull/80)）、任务 4「允许调整本周的课」（PR [#81](https://github.com/Craftr-X/fitnessWeb/pull/81)，含 21 条变异验证与双轴审阅 P0/P1 清零）、任务 6「数据页看得到训练结果」（PR [#82](https://github.com/Craftr-X/fitnessWeb/pull/82)，含 13 项变异验证与双轴审阅 P0/P1 清零）与任务 7「固定每周训练日」（PR [#83](https://github.com/Craftr-X/fitnessWeb/pull/83)）均已合入 `main`。此前 T1–T10、教学视频 Storage、反馈自动完成度 / 计划预览 / 训练顺延、首周体验三连、2026-11-28 全量体检修复、登录文案区分新老用户（PR #69）、Keep-alive 心跳加固（PR #70）、AI 产品审查 P0–P2 全量落地（PR #71）、动作示范图文对齐与近似警示（PR #72）、e2e mock keep-alive 加固（PR #73）、协作协议 v2（PR #74）以及 `p2Batch5` 日期依赖修复（PR #75）均已合入 `main`。
- 后续开发任务清单见 [`docs/2026-12-22-training-loop-tasks.md`](docs/2026-12-22-training-loop-tasks.md)（**2 → 3 → 5 → 4 → 6 → 7** 已全部合入 `main`）。
- 单测 **750** 例 / **58** 个文件（Playwright 冒烟 10 条 / 离线 6 条 / 视觉 16 条）。
- 上方「线上待办」仅需后台点选配置；下方「触发前不做」两项仍为触发制，条件未满足前不开工。

| 已完成 | PR |
|---|---|
| T1+T2 本周对比 / 蜕变入口 | [#50](https://github.com/Craftr-X/fitnessWeb/pull/50) |
| T5 CSV 导出 | [#51](https://github.com/Craftr-X/fitnessWeb/pull/51) |
| T4 账号设置 | [#52](https://github.com/Craftr-X/fitnessWeb/pull/52) |
| T3 反馈表单 | [#53](https://github.com/Craftr-X/fitnessWeb/pull/53) |
| T6 Playwright | [#54](https://github.com/Craftr-X/fitnessWeb/pull/54) |
| T7a 离线写入 | [#55](https://github.com/Craftr-X/fitnessWeb/pull/55) |
| T8 界面打磨 | [#56](https://github.com/Craftr-X/fitnessWeb/pull/56) |
| T9 趋势图按天聚合 | [#58](https://github.com/Craftr-X/fitnessWeb/pull/58) |
| 教学视频 Storage / 清洗 / 补缺口 | [#61](https://github.com/Craftr-X/fitnessWeb/pull/61) [#62](https://github.com/Craftr-X/fitnessWeb/pull/62) [#63](https://github.com/Craftr-X/fitnessWeb/pull/63) |
| T10 记组迷你趋势 + PR | [#64](https://github.com/Craftr-X/fitnessWeb/pull/64) |
| 反馈自动完成度 / 计划预览 / 训练顺延 | [#65](https://github.com/Craftr-X/fitnessWeb/pull/65) |
| 首周体验三连（休息日导向 / 弱化周切换 / 计划折叠） | [#67](https://github.com/Craftr-X/fitnessWeb/pull/67) |
| 全量体检修复（跨周记组 / 周日顺延 / 同步基线 / 切号隔离 / Turnstile 代码接入与冷却持久化） | [`1ecc790..37ede52`](https://github.com/Craftr-X/fitnessWeb/commit/37ede52) |
| 登录文案区分新老用户（含两态视觉留档） | [#69](https://github.com/Craftr-X/fitnessWeb/pull/69) |
| Keep-alive 心跳加固（防免费版自动暂停，每 6 小时真实写入） | [#70](https://github.com/Craftr-X/fitnessWeb/pull/70) |
| AI 产品审查 P0–P2 五批次全量落地（数据安全 / 口径 / UI / 分包 / CI / 体验精修） | [#71](https://github.com/Craftr-X/fitnessWeb/pull/71) |
| 动作示范图文对齐（三头臂屈伸 / 窄距俯卧撑）与近似替代警示条 | [#72](https://github.com/Craftr-X/fitnessWeb/pull/72) |
| e2e mock keep-alive 加固（防 `/__reset` `ECONNRESET`） | [#73](https://github.com/Craftr-X/fitnessWeb/pull/73) |
| 协作协议 v2（`AGENTS.md` 自包含化与 S/M/L 流程分级） | [#74](https://github.com/Craftr-X/fitnessWeb/pull/74) |
| 修复 `p2Batch5` 用例随星期几转红（固定系统日期到周一） | [#75](https://github.com/Craftr-X/fitnessWeb/pull/75) |
| 任务 1 训练页逐组记录（`#/train/:dayIdx` + 训练小结） | [#77](https://github.com/Craftr-X/fitnessWeb/pull/77) |
| 任务 2 重排今日页（今日课卡 6 态 + 7 天状态条） | [#78](https://github.com/Craftr-X/fitnessWeb/pull/78) |
| 任务 3 计划页改为看和调（一屏 7 天 + 训练收口） | [#79](https://github.com/Craftr-X/fitnessWeb/pull/79) |
| 任务 5 按实际记录建议重量（建议 + 预填 + 视觉留档） | [#80](https://github.com/Craftr-X/fitnessWeb/pull/80) |
| 任务 4 允许调整本周的课（加 / 删动作、改组数、挪训练日、训练中换动作） | [#81](https://github.com/Craftr-X/fitnessWeb/pull/81) |
| 任务 6 数据页看得到训练结果（力量变化 + 日历单日明细 + 两栏重排） | [#82](https://github.com/Craftr-X/fitnessWeb/pull/82) |
| 任务 7 固定每周训练日（`Profile.trainWeekdays` + 星期选择器） | [#83](https://github.com/Craftr-X/fitnessWeb/pull/83) |
| 修复 `@visual` 用例周六日期依赖与休息日防抖竞态 | [#84](https://github.com/Craftr-X/fitnessWeb/pull/84) |
| 反馈入口主推「复制 + 微信群」并降级 `mailto` | [#85](https://github.com/Craftr-X/fitnessWeb/pull/85) |
| 示范视频与动作语义对齐修复（10 项对齐 + 226 条外链全绿） | [#86](https://github.com/Craftr-X/fitnessWeb/pull/86) |

2026-11-20 删除已合入的 `docs/demo-supabase-storage-spec`（本地 + `origin`）。PR #60 当时是关闭未合并，其提交已随 #61 进入 `main`。

---

## 本轮文档对齐（2026-11-21）

- [x] README 单测口径 377 → **381**（badge / 技术栈 / 常用命令 / 目录）
- [x] README 功能特性补「休息日导向 / 首周不催收尾」；更新日志补 #65、#67
- [x] TODO 核对哈希 → `cb0eb5a`（#67）；完成表补 #67

### 可选下一刀（未排期，非触发制）

- ~~登录文案区分新老用户（勿对全新用户写「欢迎回来」）~~ ✅ 已完成（PR #69，方案 `docs/2026-11-28-login-copy-new-vs-returning-plan.md`）
- ~~反馈入口默认强调「复制 + 微信群」，`mailto` 降级~~ ✅ 已完成（PR [#85](https://github.com/Craftr-X/fitnessWeb/pull/85)，方案 `docs/2026-12-28-feedback-copy-wechat-plan.md`）
- Tab 切换骨架屏代替空 Spinner
- 引导第 2 步拆短 / 收「高级」
- e2e 器械登录夹具去重：`loginAndOnboardDumbbell` 在 5 个 spec 里各有一份（`train-session` / `visual-train-session` / `visual-today-focus` / `visual-plan-overview` / `visual-plan-edit`），统一到 `e2e/helpers.ts` 并加器械参数（任务 4 审阅 P2-2，2026-12-25 裁定另立，不并入功能 PR）
- `planDiff` 按动作名对齐：当天加动作后，插入点之后的反馈调整不再进入差异卡片（任务 4 审阅 P3-4，已知局限，`main` 既有行为）
- ~~修复既有 `@visual` 用例的周六日期依赖：`e2e/visual-plan-overview.spec.ts:118` 与 `e2e/visual-today-focus.spec.ts:166` 在周六运行因默认 3 天/周休息日排期失败（2026-12-26 任务 6 独立测试实跑发现，范围外问题单独记入待办）~~ ✅ 已完成（PR [#84](https://github.com/Craftr-X/fitnessWeb/pull/84)）

---

## 触发前不做

backlog 以本文件为唯一权威（2026-11-14 路线评审裁定，`AGENTS.md` 只做指引）：

1. **完整历史页**（原 3b）：任一用户任一动作的 `setLogs` 逼近 `EXERCISE_LOG_CAP = 30`，或训练日历跨度 ≥ 8 周。此前「等 4 周再评」已作废。
2. **PWA / Service Worker 应用壳离线**：移动端占比明显上升，或用户主动问能否装到手机。这不是永久否决，未触发就不做。

---

## 已决定不做

- **GitHub issue #17**（身材照片对比 + 全维度体测 + AI 健康分析 + 激励报告）：2026-11-11 判定不符合实际。实现 PR #30 / #31 / #32 已于 2026-08-11 关闭且未合入。
- **T7b**：按域分表 / 版本号 / 字段级合并。要动 schema 与 RLS，漏一张表就会跨用户泄露。多设备仍是整文档 last-write-wins。
- **生产构建 e2e**（2026-11-10）：不新增 `build + vite preview`。现有 dev server e2e 保持不动。
- **巨型文件拆分**（`WeeklyPlan.tsx` / `Home.tsx`）：纯内部重构，用户看不见。
- **浏览器对比度数值实测**：T8 只做了类名收敛、源码回归和截图目视，没有跑对比度工具。
- **删未引用 ui 组件**：不成立，现有组件都在用。
- **`DEFAULT_PROFILE.heightCm`**：活字段（BMI、页头、CSV、蜕变报告），不是死代码。
- **T10 明确不含**：新历史页、改 `EXERCISE_LOG_CAP`、改 schema / RLS、新增 localStorage key、自重/时间类次数趋势、替换本周三格纪录卡。

---

## 工作区里不要入库的本地文件

`.superpowers/` 是过程笔记，`docs/code-map/` 是未跟踪的架构 HTML。都不是产品待办，默认不提交。
