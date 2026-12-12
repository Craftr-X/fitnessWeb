# FitUp 产品与工程统一优化路线图（07-improvement-roadmap）

> 编制时间：2026-12-12  
> 综合依据：`01-pm-review.md`、`02-uiux-review.md`、`03-frontend-arch-review.md`、`04-backend-data-review.md`、`05-qa-review.md` 及 `06-browser-experience.md` 实测截图与 DOM 数据  
> 约束遵守：严格遵循 [AGENTS.md](file:///Users/1024/ai-coding-projects/fitnessWeb/AGENTS.md) 三条硬约束（读失败期间禁止自动 upsert 云端；不随意新增 `localStorage` key；不破坏 `fitupLocalKeys()` 删除权），并尊重 [TODO.md](file:///Users/1024/ai-coding-projects/fitnessWeb/TODO.md) 已裁定边界（触发前不做完整历史页与 PWA；不做 T7b 分表与纯形式拆分大文件）。

---

## 一、总览与优先级分布

| 优先级 | 定义 | 任务数 | 核心目标 |
|---|---|---|---|
| **P0** | 安全、数据丢失、核心崩溃/业务阻断 | 6 项 | 堵死离线覆盖云端、缓存丢失清库、公式注入、页面崩溃与脚本死锁漏洞 |
| **P1** | 阻碍核心用户流程、严重口径冲突与多端适配/门禁缺陷 | 9 项 | 修复周数/完成度打架、日卡锁死、换动作重复、390px 溢出、对比度、Tailwind 失效类、分包与 CI 缺口 |
| **P2** | 明显的视觉、交互、性能、测试与运维加固问题 | 7 项 | 优化记组输入、焦点/a11y、示范播放体验、冷却与草稿隔离、Schema/脚本幂等及 E2E 去噪 |
| **P3** | 长期产品体验与架构演进 | 3 项 | 收敛长期体验打磨、营养/命名体系升级与类型严谨度提升 |

---

## 二、P0 问题清单（安全 / 数据丢失 / 核心错误）

### P0-1 · 读失败（`loadError`）期间禁止自动跨周推进，防止旧缓存标脏覆写云端
- **具体位置**：`app/src/pages/Home.tsx:100-118`（`rolledOver` effect）、`app/src/lib/store.ts:680-689, 733-737, 767`
- **问题证据**：`store.ts:682-688` 在读云端失败时置 `loadError` 并设 `ready=true`；`Home.tsx:102` 未判断 `loadError`，直接基于旧缓存执行 `setWeekPlan(next)` 触发 `markCloudDirty`，点击「重试」时整份重推覆盖另一台设备新数据。
- **用户影响**：多端用户弱网打开应用，即使未做任何操作，重连后也可能覆盖丢失他端本周训练记录。
- **解决方案**：在 `Home.tsx:102` 增加 `|| loadError` 守卫并纳入依赖数组，确保仅在云端正常同步就绪后评估跨周。
- **修改文件**：`app/src/pages/Home.tsx`、`app/src/test/home.test.tsx`（新增）
- **预计工作量**：0.25 人天
- **回归测试要求**：单测覆盖 `loadError` 非空时跨周不修改 `weekPlan`、不触发 `markCloudDirty`，`retry()` 清空 `loadError` 后正常推进。

### P0-2 · `dirty=true` 但本地缓存缺失/损坏时防止默认空状态清空云端
- **具体位置**：`app/src/lib/store.ts:620-634, 650, 675-701, 725-734`
- **问题证据**：当 `localStorage` 写入缓存遇 `QuotaExceededError` 或 JSON 损坏使 `readCache()` 返回 `null`，但 `dirty='1'` 仍在时，`state` 初始化为非空 `defaultCloudState()`；`mergeRemoteState(prev, remote, true)` 仅填补 `undefined` 域，导致远端真实数据被全部丢弃并在 800ms 后被空状态覆盖。
- **用户影响**：缓存损坏或配额满时直接抹除账号在云端的全部历史健康数据。
- **解决方案**：`store.ts:675` 检测到 `isCloudDirty(userId) && !readCache(userId)` 时先 `clearCloudDirty(userId)` 再正常拉取远端覆写；仅当本地真实缓存非空时才走 `protectLocal=true`，并将 `syncedStateRef` 更新移出 `setState` updater。
- **修改文件**：`app/src/lib/store.ts`、`app/src/test/useCloudStorage.test.ts`
- **预计工作量**：0.5 人天
- **回归测试要求**：单测模拟 `dirty='1'` + 缓存缺失/损坏，断言拉取远端数据不被丢弃且不触发空状态回写。

### P0-3 · 本地缓存/旧版数据清洗加固、跨号防串号、`todayPlan` 兜底与 6 处 `Date` `NaN` 防护
- **具体位置**：`app/src/lib/sync.ts:46-73, 138-159`、`app/src/lib/store.ts:598-609, 702-709`、`app/src/pages/Home.tsx:247`、`app/src/sections/Overview.tsx:98, 368`、`app/src/sections/BodyData.tsx:354`、`app/src/sections/Feedback.tsx:296`、`app/src/lib/weightChart.ts:36`、`app/src/lib/weekCompare.ts:38-39`、`app/src/lib/exportCsv.ts:58`
- **问题证据**：`readCache()` 与 `readLegacyData()` 未做结构清洗（遇畸形 `setLogs`/`weekPlan` 直接崩溃或丢失整份缓存）；旧版 `fitup:*` 迁完永不清理，同一浏览器切新号会把他人历史数据上传到新号；6 处裸 `format(new Date(str + 'T00:00:00'), ...)` 缺 `isNaN` 检查。
- **用户影响**：脏缓存引发白屏崩溃；共用设备换账号导致个人健康隐私串号泄漏。
- **解决方案**：抽出 `sanitizeCloudData` 供 `readCache`/`readLegacyData`/`loadUserData` 共用并校验 `days.length >= 7` 及内部字段；迁移成功并写入 `fitup:u:${userId}` 后清理 6 个旧版 `LS_KEYS`；抽共享 `parseLocalDate` / `formatLocalDate` 安全处理日期；`todayPlan` 缺省兜底 `rest` 日。
- **修改文件**：`app/src/lib/sync.ts`、`app/src/lib/store.ts`、`app/src/pages/Home.tsx`、`app/src/sections/Overview.tsx`、`app/src/sections/BodyData.tsx`、`app/src/sections/Feedback.tsx`、`app/src/lib/weightChart.ts`、`app/src/lib/weekCompare.ts`、`app/src/lib/exportCsv.ts`
- **预计工作量**：1 人天
- **回归测试要求**：补充 `sync.test.ts`、`store.test.ts` 与 `accountSwitch.test.tsx` 用例，验证畸形缓存降级不崩溃、非法日期不抛 `RangeError`、迁移完成后二次新号登录不再串号。

### P0-4 · `retry()` 死锁、`withTimeout` 请求未中止及同浏览器多标签并发防删号复活
- **具体位置**：`app/src/lib/store.ts:23-61, 649-787`、`app/src/lib/sync.ts:27-41, 86-127`、`app/src/lib/account.ts:90-106`
- **问题证据**：`loadError` 下点 `retry()` 若请求在途期间又有新编辑，`loadError` 永不清零形成同步死锁；`withTimeout` 不取消底层 `fetch`，超时后迟到写请求可覆写更新状态；缺少 `storage` 事件监听，另一标签删号后挂起防抖可重新 upsert 复活 `user_data`。
- **用户影响**：弱网重试卡死、慢网乱序丢最近修改、多开标签页覆盖或删号复活。
- **解决方案**：`retry()` 成功时无条件清 `loadError` 与更新 `syncedStateRef`；为 `sync.ts` / `account.ts` 接入 `AbortController` + `.abortSignal()` 并在 `useCloudStorage` 序列化在途写请求；监听 `window` `storage` 事件同步缓存与感知删号清盘并取消防抖定时器（不新增 `localStorage` key）。
- **修改文件**：`app/src/lib/store.ts`、`app/src/lib/sync.ts`、`app/src/lib/account.ts`、`app/src/test/syncTimeout.test.ts`、`app/src/test/useCloudStorage.test.ts`
- **预计工作量**：1 人天
- **回归测试要求**：单测模拟 `retry()` 并发编辑、`AbortSignal` 超时中止、跨标签 `storage` 删号中止防抖；跑通 `@offline` E2E。

### P0-5 · CSV 公式注入防护（CWE-1236）与站长清理 `auth.users` SQL 加宽限期
- **具体位置**：`app/src/lib/exportCsv.ts:9-14, 23-34, 58, 75-83`、`app/src/lib/account.ts:53-61`、`docs/2026-10-18-account-data-rights.md:35-36`
- **问题证据**：`csvCell` 未对以 `= + - @ \t \r` 开头的字符串做前置单引号转义；`checksCsv` 未校验日期；`weightsCsv` 未排序；`downloadCsv`/`downloadExport` 同步 `revokeObjectURL`；站长清理 `auth.users` SQL 无时间宽限会直接误删未完成首行写入的新用户/离线用户。
- **用户影响**：异常数据导出在 Excel/WPS 打开可能触发公式注入；站长运行文档 SQL 有误删活账号风险。
- **解决方案**：`csvCell` 对字符串触发符前置 `'`；`weightsCsv` 排序并校验 `checksCsv` 日期；延迟 1000ms `revokeObjectURL`；清理 SQL 增加 7 天时间宽限条件。
- **修改文件**：`app/src/lib/exportCsv.ts`、`app/src/lib/account.ts`、`app/src/test/exportCsv.test.ts`、`docs/2026-10-18-account-data-rights.md`
- **预计工作量**：0.25 人天
- **回归测试要求**：`exportCsv.test.ts` 新增公式注入与负数、非法日期断言。

### P0-6 · `TurnstileWidget` 脚本失败重试死锁、`ErrorBoundary` 标志永久锁定与 `Onboarding` `NaN` 写入修复
- **具体位置**：`app/src/components/TurnstileWidget.tsx:31-58`、`app/src/components/ErrorBoundary.tsx:13, 34-37, 52`、`app/src/pages/Onboarding.tsx:41, 119-125, 154-157, 245-266, 466`
- **问题证据**：`TurnstileWidget` 失败后保留无效 `<script>` 节点致重试永久 pending；`ErrorBoundary` `fitup:chunk-reload` 永不清除使二次发版失效；实测截图 `03-onboarding` 与代码表明清空年龄点「先看计划」跳过校验，`clamp(NaN, ...)` 返回 `NaN`（持久化成 `null`）。
- **用户影响**：人机脚本偶发失败后无法重试登录；发版后老标签页报错；新用户引导可能落入 `null cm` 与 `NaN` BMI。
- **解决方案**：`TurnstileWidget` 加载失败移除失效 `<script>` 并加超时保护；`ErrorBoundary` 改时间戳 TTL 并于手动刷新清除；`Onboarding` `clamp` 兜底 `Number.isFinite`，`previewQuick` 前置 `isBasicsValid` 校验。
- **修改文件**：`app/src/components/TurnstileWidget.tsx`、`app/src/components/ErrorBoundary.tsx`、`app/src/pages/Onboarding.tsx`
- **预计工作量**：0.5 人天
- **回归测试要求**：补 `turnstile.test.tsx` 脚本失败重加载、`errorBoundary.test.tsx` 与 `onboarding.test.tsx` `NaN` 拦截单测。

---

## 三、P1 问题清单（阻碍核心流程 / 严重口径与体验缺陷）

### P1-1 · 统一「本周完成度 / 训练天数 / 坚持周数 / 体重变化语义」口径
- **具体位置**：`app/src/lib/weekCompare.ts:45-55`、`app/src/lib/transformation.ts:17, 86, 112-116`、`app/src/components/TransformationDialog.tsx:30-35`、`app/src/sections/WeeklyPlan.tsx:642-657`
- **问题证据**：`weekCompare` 计入休息日导致「今日」同屏两张卡百分比与天数矛盾；实测截图 `11-transformation-390-dark.png` 显示第 4 周界面大标题为「已坚持 1 周」；目标权重语义存在三份不等价实现。
- **用户影响**：首页统计相互矛盾，坚持 4 周以上用户被告知「已坚持 0/1 周」，严重损伤数据可信度。
- **解决方案**：`weekCompare` 复用 `calcWeekProgress(weekPlan, checks)`；`WeeklyPlan` 勾选休息日条目不再对 `activity` 计为训练日；`transformation` 的 `weeksPersisted` 统一取 `Math.max(weekPlan.week, feedbacks.length)`；全站收口复用 `weightDeltaTone`。
- **修改文件**：`app/src/lib/weekCompare.ts`、`app/src/lib/transformation.ts`、`app/src/components/TransformationDialog.tsx`、`app/src/sections/WeeklyPlan.tsx`、`app/src/sections/Overview.tsx`、`app/src/sections/BodyData.tsx`
- **预计工作量**：0.75 人天
- **回归测试要求**：更新并扩充 `weekCompare.test.ts` 与 `transformation.test.ts`；Playwright 验证第 4 周蜕变弹窗显示「已坚持 4 周」。

### P1-2 · 修复计划页核心交互 Bug：目标日卡不可折叠、动作替换同日重复与读错周次、默认 3/2 天酸痛减量失效
- **具体位置**：`app/src/sections/WeeklyPlan.tsx:494-548, 551, 555, 584-589, 603-622, 976, 1020`、`app/src/lib/planEngine.ts:131-288, 614-620, 678-700, 818, 839-857`、`app/src/lib/demos.ts`
- **问题证据**：实测点击跳转后的周一卡片连续两次点击仍 `aria-expanded="true"`；`06-plan-swap-390-light.png` 实证替换「哑铃卧推」仅提供当日已在练的「哑铃肩上推举 / 哑铃三头臂屈伸」；替换还误传了 `weekPlan.week`（应为 `week - 1`）反馈；`SORENESS_GROUP` 不匹配 `push`/`pull`/`fullbody` 导致默认 2/3 天计划酸痛减量失效；`confirming` 共用串扰；`ExerciseLogDialog` 缺 `key`；`copyWeekPlanFromProfile` 忽略来源 `startDate`。
- **用户影响**：核心训练计划页面的折叠、换动作、反馈减量与沿用下周均存在真实功能错乱。
- **解决方案**：用一次性 token ref 将 `focusDi` 并入 `expandedDays` 解锁折叠；`POOL` 各肌群补足独立备选动作（同步补齐 `demos.ts`）并在 `listAlternatives` 排除当日全部已练动作；拓展 `SORENESS_GROUP` 为一对多肌群映射；拆开二段确认态、加 `ExerciseLogDialog` `key`、修正 `week - 1` 传参与 `copyWeekPlanFromProfile` 推进逻辑。
- **修改文件**：`app/src/sections/WeeklyPlan.tsx`、`app/src/lib/planEngine.ts`、`app/src/lib/demos.ts`、`app/src/test/planEngine.test.ts`、`app/src/test/weeklyPlan.swap.test.tsx`
- **预计工作量**：1.5 人天
- **回归测试要求**：跑通 `demos.coverage.test.ts`、`planEngine.test.ts`（覆盖 2/3/4/5 天酸痛与替换排除当日动作）、`weeklyPlan.swap.test.tsx` 及新增日卡折叠单测与 E2E。

### P1-3 · 修复周末新用户引导与「先看计划」主按钮错位
- **具体位置**：`app/src/pages/Onboarding.tsx:169-193`、`app/src/components/TodayHero.tsx:59-75`、`app/src/sections/WeeklyPlan.tsx:683-713`
- **问题证据**：快速预览把「开始第 1 周（增肌+徒手默认）」设为主按钮且隐藏第 5–6 天；周末新用户首日即在 `WeeklyPlan` 见到催交反馈的周日横幅，且 `TodayHero` 导向前 5–6 天已过去的本周一（见 `04-today-390-light.png`）。
- **用户影响**：新用户易被误锁在错误默认计划中，周末注册首日体验割裂。
- **解决方案**：`preview.quick` 时将「继续完善偏好」设为主按钮并标注默认预览条件；第 1 周且 `done === 0` 时周日柔化或隐藏催交反馈横幅；`nextTrainIdx < todayIdx` 时文案改为引导预览下周而非补打过去周一。
- **修改文件**：`app/src/pages/Onboarding.tsx`、`app/src/components/TodayHero.tsx`、`app/src/sections/WeeklyPlan.tsx`
- **预计工作量**：0.5 人天
- **回归测试要求**：单测覆盖 `previewQuick` 主次按钮层级、周末首日新用户不显示周日催促横幅；同步核对 `login-onboarding.spec.ts`。

### P1-4 · 修复 Tailwind v3.4 失效类、OTP 第 2–6 格缺左边框及训练日历双圆点覆盖
- **具体位置**：`app/src/index.css:175-193`、`app/src/pages/Auth.tsx:321, 373-379`、`app/src/components/ui/{input,textarea,dialog,calendar,toggle-group}.tsx`、`app/src/pages/Onboarding.tsx:356-363`、`app/src/sections/WeeklyPlan.tsx:264`、`app/src/components/ExerciseDemoButton.tsx:215`、`app/src/pages/Home.tsx:279`、`app/src/components/AppSplash.tsx:18`
- **问题证据**：实测 `01-auth-email-390-dark.png` 非法邮箱边框仍是青绿（`aria-invalid:` 生成 0 条 CSS）；`02-auth-otp-390-dark.png` 第 2–6 格 `borderLeftWidth: 0px`；`07-data-390-light.png` 12 日仅见蓝点不见称重橙点；隐藏器械单选无 `focus-visible` 轮廓。
- **用户影响**：表单错误视觉反馈失效、日历丢失称重标记、键盘导航焦点不可见。
- **解决方案**：将 Tailwind v4 语法全面替换为 v3.4 合法写法（`aria-[invalid=true]:`、`outline-none`、`has-[:focus]:`、`h-[18px] w-[18px]`、`bg-emerald-400/10`）；`InputOTPSlot` 补 `border`；日历 `.rdp-dot-weigh` 改 `::before` 错开展示；器械标签补 `has-[:focus-visible]:ring-2`。
- **修改文件**：上述 CSS、Auth、Onboarding 与 UI 原语文件
- **预计工作量**：0.75 人天
- **回归测试要求**：`npm run build` 后检索产出 CSS 确认规则生效，Playwright 截图核验报错红框、6 格完整边框与日历双点。

### P1-5 · 修复 `390px` 营养弹层横向溢出、体重历史表裁切及 `768/1440px` 折叠卡片拉伸空白
- **具体位置**：`app/src/sections/Nutrition.tsx:83, 112-129`、`app/src/sections/BodyData.tsx:192-265, 340-367`、`app/src/sections/Overview.tsx:164-185`、`app/src/sections/WeeklyPlan.tsx:317, 335, 373, 790`、`app/src/sections/Feedback.tsx:128, 176`、`app/src/pages/Home.tsx:500, 532`
- **问题证据**：实测 `09-nutrition-390-light.png` 弹窗内容 `scrollWidth = 518px > 356px`；`07-data-table-390-light.png` 裁掉 BMI 与删除列；`05-plan-tablet-768-light.png` 折叠「周二」被拉高至 `592px`；`08-feedback-768-light.png` 弹窗内嵌双栏挤压留白且关闭 `×` 压卡片。
- **用户影响**：手机端无法在营养页完整浏览卡片与表格、无法方便删除体重记录；平板/桌面计划页出现大片空白框。
- **解决方案**：`Nutrition` 表格允许小贴士换行、`DialogContent` 补标准 `DialogHeader` 避让关闭按钮；`BodyData` 390px 下历史记录切卡片行（桌面保留表格）与表单响应布局；`WeeklyPlan.tsx:790` 补 `items-start` 且记组网格末列改为 `2.75rem`；`Feedback` 弹窗改单栏；`Overview` 3 栏防断词。
- **修改文件**：`Nutrition.tsx`、`BodyData.tsx`、`WeeklyPlan.tsx`、`Feedback.tsx`、`Overview.tsx`、`Home.tsx`
- **预计工作量**：1.25 人天
- **回归测试要求**：Playwright 在 `390×844` / `768×1024` / `1440×900` 校验所有页面与弹窗 `scrollWidth <= clientWidth` 并重采截图目视验收。

### P1-6 · 修复全站 WCAG 对比度不足、`RestTimer` 遮挡底部操作及高频按钮热区不足
- **具体位置**：`app/src/index.css:14, 22, 54`、`app/src/components/TodayHero.tsx:79, 95, 105`、`app/src/components/RestTimer.tsx:80-115`、`app/src/pages/Home.tsx:391`、`app/src/sections/WeeklyPlan.tsx:414, 689, 715, 825, 850, 933-952`、`app/src/components/SettingsDialog.tsx:97, 144`、`app/src/pages/Auth.tsx:434, 460`
- **问题证据**：浅色 `--primary`（3.80:1）、深色 `--destructive` 文本（2.80:1，见 `10-settings-390-dark.png`）、`TodayHero`（2.27–2.54:1）与双横幅（1.99–2.51:1）均低于 4.5:1；`RestTimer` `z-50` 在 `05-plan-mobile-390-dark.png` 压住日卡与弹层底部，预设键仅 `33×20px`；顺延与示范按钮仅 `28×28px`。
- **用户影响**：阳光下/深色环境下文字辨识吃力；手机训练单手易误触或被悬浮计时器遮挡操作按钮。
- **解决方案**：调深 `--primary`/`--destructive`/渐变色阶达 ≥4.5:1；`RestTimer` 改 `z-40` + `safe-area-inset-bottom` + 扩充预设键热区，`<main>` 增 `pb-24`；高频训练图标按钮扩至 ≥40–44px，顺延增加确认/撤销保护。
- **修改文件**：`index.css`、`TodayHero.tsx`、`RestTimer.tsx`、`Home.tsx`、`WeeklyPlan.tsx`、`ExerciseDemoButton.tsx`、`SettingsDialog.tsx`、`Auth.tsx`
- **预计工作量**：1 人天
- **回归测试要求**：390/1440 深浅色截图核验对比度、无遮挡及按钮尺寸回归。

### P1-7 · 修复 `vite.config.ts` 分包失效（487KB 主包）及路由/弹层按需懒加载
- **具体位置**：`app/vite.config.ts:29-36`、`app/src/App.tsx:5-6`、`app/src/pages/Home.tsx:39`、`app/src/sections/Overview.tsx:25-26`、`app/src/lib/celebrate.ts:1`
- **问题证据**：实测 `app/dist/assets/` 中 `supabase` 分包仅 `772 B`，`react` 仅 `48 KB`，ReactDOM 与整个 Supabase SDK 留在 `498 KB` 主包内；`App.tsx` 静态导入 `Home` 与 `Auth`。
- **用户影响**：未登录用户首屏下载大量已登录代码；任意微小业务改动破坏 ReactDOM 与 Supabase 浏览器长缓存。
- **解决方案**：改为函数式 `manualChunks` 捕获 `react`/`react-dom`/`scheduler`/`react-router` 与 `/@supabase/`（严守不预打包 `recharts`）；`App.tsx`、`Onboarding`、`TransformationDialog` 改 `React.lazy`；`celebrate.ts` 改动态导入 `canvas-confetti`。
- **修改文件**：`app/vite.config.ts`、`app/src/App.tsx`、`app/src/pages/Home.tsx`、`app/src/sections/Overview.tsx`、`app/src/lib/celebrate.ts`
- **预计工作量**：0.5 人天
- **回归测试要求**：`npm run build` 检查 `dist/assets/` 分包体积与 `dist/index.html` 无 `recharts` `modulepreload`，`npm run test` 与 `@smoke` 全绿。

### P1-8 · 修复 `mock-supabase.mjs` 缺 Storage/DELETE 故障注入与 CI 门禁缺口
- **具体位置**：`app/e2e/mock-supabase.mjs:197-261`、`app/e2e/offline-write.spec.ts:124-134`、`.github/workflows/ci.yml:37-40, 77-98`
- **问题证据**：实测打开示范产生 `ERR_BLOCKED_BY_ORB` 后穿透请求公网；`mock-supabase.mjs` `DELETE` 未调用 `applyFault`；`offline-write.spec.ts` 存在 `cache === null` 竞态假阳与缺失 `afterEach` 故障清理；CI 中 `e2e` 不拦 `main` push 也未跑 `@smoke × 3` 与失败 artifact 上传。
- **用户影响**：Storage 回退与删号失败路径在 E2E 中处于失真盲区；直接合入/推 `main` 绕过 E2E 门禁直接发版。
- **解决方案**：`mock-supabase.mjs` 补齐 `DELETE` `applyFault`、`/storage/v1/` 可控路由与 Auth/RLS 模拟开关；加固 `offline-write.spec.ts`；在 `ci.yml` 增加 `main` push E2E 拦截、`@smoke × 3` 循环与 `actions/upload-artifact`。
- **修改文件**：`app/e2e/mock-supabase.mjs`、`app/e2e/offline-write.spec.ts`、`.github/workflows/ci.yml`
- **预计工作量**：0.75 人天
- **回归测试要求**：`@smoke` 连跑 3 次全绿 + `@offline` 全绿，验证离线与 Storage 404 不穿透外网。

### P1-9 · 补齐核心模块单测、测试 TS 检查与关键 E2E 覆盖
- **具体位置**：`app/src/test/`、`app/e2e/`、`app/tsconfig.app.json`、`app/package.json`
- **问题证据**：`Onboarding.tsx`、`ErrorBoundary.tsx`、`TransformationDialog.tsx`、`useCountUp.ts`、`loadUserData` 零单测；`Home.tsx` 与 `Auth.tsx` 缺失核心异常路径单测；`tsc -b` 排除全部测试文件；E2E 缺失 `768×1024` 平板、动作替换、重定制、体重 CRUD、负重记组、`503` 重试与退出登录用例。
- **用户影响**：核心编排模块改动缺乏回归保护网，测试代码签名漂移难及早发现。
- **解决方案**：新增 `onboarding.test.tsx`、`home.test.tsx`、`auth.test.tsx`、`errorBoundary.test.tsx`、`transformationDialog.test.tsx`、`syncLoad.test.ts`；新增 `tsconfig.test.json` 纳入 CI；补齐 `@smoke` / `@offline` / `@visual`（含 `768×1024`）缺口，同步更新 `README.md` 与 `TODO.md` 单测口径。
- **修改文件**：上述新增单测文件、E2E 用例、`app/tsconfig.test.json`、`app/package.json`、`README.md`、`TODO.md`
- **预计工作量**：3 人天
- **回归测试要求**：`lint` 0 error、`tsc -p tsconfig.test.json --noEmit` 通过、全量单测全绿、`@smoke × 3` 与 `@offline` 全绿。

---

## 四、P2 问题清单（体验 / 性能 / 脚本与测试质量）

### P2-1 · 记组弹窗空初始值与脏草稿保护、身高输入修复及趋势/恢复文案对齐目标
- **具体位置**：`app/src/sections/WeeklyPlan.tsx:169-174, 258`、`app/src/sections/Overview.tsx:189-196`、`app/src/sections/BodyData.tsx:151-180, 328-330`、`app/src/sections/Nutrition.tsx:74, 162`
- **证据与方案**：首次记组输入 `["0",...]` 改空串露出 `placeholder`，有未保存修改时点遮罩轻确认防误关；`Overview` 身高改字符串草稿+合法区失焦落库；`BodyData` 表单包 `<form>` + 保存 toast + 按 `weightGoal` 切换趋势说明；`Nutrition` 回退 `profile.weightKg` 且不硬编码「拖慢增肌」。
- **修改文件**：`WeeklyPlan.tsx`、`Overview.tsx`、`BodyData.tsx`、`Nutrition.tsx`
- **预计工作量**：0.75 人天 · **回归要求**：`weeklyPlan.setlog.test.tsx`、新增表单边界单测。

### P2-2 · `SettingsDialog` 取消全选邮箱、统一 `90dvh` 弹窗尺寸、补齐 ARIA 与 `prefers-reduced-motion`
- **具体位置**：`app/src/components/SettingsDialog.tsx:79-81`、`app/src/sections/BodyData.tsx:360`、`app/src/components/ExerciseDemoButton.tsx:208, 218`、`app/src/sections/Overview.tsx:425`、`app/src/components/ui/dialog.tsx:85`、`app/src/index.css:163-173`
- **证据与方案**：只读邮箱改为展示文本块；补齐删除/示范/表单控件 `aria-label` 与 `htmlFor`、`role="alert"`；`90vh` 统一为 `90dvh`，`DialogHeader` 统一 `text-left`；`prefers-reduced-motion` 覆盖 `animate-pulse`、弹窗过渡、`scrollIntoView` 与双帧图暂停控制。
- **修改文件**：`SettingsDialog.tsx`、`BodyData.tsx`、`ExerciseDemoButton.tsx`、`Overview.tsx`、`dialog.tsx`、`index.css`、`Auth.tsx`、`Feedback.tsx`、`Onboarding.tsx`、`WeeklyPlan.tsx`
- **预计工作量**：0.75 人天 · **回归要求**：`settingsDialog.test.tsx`、键盘 Tab 与视觉截图复检。

### P2-3 · `ExerciseDemoButton` 角标移位与失败重试、`TodayHero` 与 `<TabsList>` 稳定性调整
- **具体位置**：`app/src/components/ExerciseDemoButton.tsx:140-144, 180, 220`、`app/src/pages/Home.tsx:414-441`
- **证据与方案**：示范角标移至 `top-1.5 left-1.5` 避开视频控件，`failed` 状态增「点击重试」按钮，标题行补 `pr-8`；将 `<TabsList>` 移至 `TodayHero` 之前（或把完整版 `TodayHero` 置入 `today` Tab），消除切换 Tab 时的 ~300px 导航栏跳动。
- **修改文件**：`ExerciseDemoButton.tsx`、`Home.tsx`、`TodayHero.tsx`
- **预计工作量**：0.5 人天 · **回归要求**：`demoMedia.test.tsx`、`routing-refresh.spec.ts` 与相关 E2E 选择器核对。

### P2-4 · 重定制体重同步与预警、OTP 冷却绑定邮箱、Auth 错误中文化与 `useCountUp` 修复
- **具体位置**：`app/src/pages/Home.tsx:155-159, 179-186`、`app/src/pages/Auth.tsx:18, 141-154, 196-264`、`app/src/hooks/useAuth.ts:21-68`、`app/src/hooks/useCountUp.ts:15-26`、`app/src/lib/account.ts:124-137`
- **证据与方案**：`handleRebuild` 弹窗明示重置范围并把变更后的体重同步到 `weights`；Auth 冷却绑定 `{ email, until }` 且改单计时器+加 `try/finally`；`useAuth` 加卸载守卫与错误码中文映射；`useCountUp` 修复 StrictMode+reduced-motion 冻结及 `duration <= 0` 的 `NaN`；`handleSignOut` 增等待态与 `deleteAccount` 捕获 `signOut` 异常。
- **修改文件**：`Home.tsx`、`Auth.tsx`、`useAuth.ts`、`useCountUp.ts`、`account.ts`、`Onboarding.tsx`
- **预计工作量**：1 人天 · **回归要求**：`turnstile.test.tsx`、`useAuth.test.tsx`、`account.test.ts` 及新增 `useCountUp.test.ts`。

### P2-5 · `Feedback` 草稿隔离防整树重渲染、剪贴板降级及 `checks` 历史清理
- **具体位置**：`app/src/sections/Feedback.tsx:45-62, 121-124, 205-210`、`app/src/sections/WeeklyPlan.tsx:645, 659-681`
- **证据与方案**：草稿加 `(week, cycleId)` 归属或用 ref 暂存以免每次击键重渲染 `Home`；切换新周/沿用时清空旧周草稿；`copyLatest` 增剪贴板异常降级与定时器清理；`Textarea` 补 `maxLength={500}`；取消打卡从 `checks` `delete` 键且跨周/推进新周清理旧周 `checks` 键；补 `Feedback` 已有反馈回填。
- **修改文件**：`Feedback.tsx`、`WeeklyPlan.tsx`、`Home.tsx`
- **预计工作量**：0.75 人天 · **回归要求**：`feedback.preview.test.tsx`、`store.test.ts` 与跨周草稿单测。

### P2-6 · `useCloudStorage` 稳定 Setter/跳过冗余序列化、日历 $O(1)$ 查询、删重单测与 E2E 去噪
- **具体位置**：`app/src/lib/store.ts:721-740, 804-830`、`app/src/sections/BodyData.tsx:63-95`、`app/src/test/store.test.ts:659-681`、`app/src/test/setup.ts`、`app/e2e/visual-t9-chart.spec.ts:84`
- **证据与方案**：`useMemo` 缓存 7 个 setter；仅 `state !== cachedStateRef.current` 时写 `localStorage`；`<AnimatedNumber>` 隔离 `useCountUp` 帧渲染；`BodyData` 日历用 `Set` 查询；删除 `store.test.ts:659-681` 重复块；`setup.ts` 下沉 `elementFromPoint` stub；E2E 使用 `page.clock` 与路径稳定检测代替 `waitForTimeout(2000)`。
- **修改文件**：`store.ts`、`BodyData.tsx`、`store.test.ts`、`setup.ts`、`visual-t9-chart.spec.ts`
- **预计工作量**：1 人天 · **回归要求**：全量 `test`、`test:visual` 无超时稳定通过。

### P2-7 · Supabase Schema/Storage 幂等约束加固、`mirror-demos.mjs` 健壮性与 `keepalive.yml` 外部兜底
- **具体位置**：`app/supabase/schema.sql`、`app/supabase/storage-exercise-demos.sql`、`app/scripts/mirror-demos.mjs`、`.github/workflows/keepalive.yml`
- **证据与方案**：`schema.sql` 加 `jsonb_typeof = 'object'`、`pg_column_size <= 524288`、服务端 `updated_at` 触发器、`to authenticated` initPlan 与 `drop policy if exists`；`storage-exercise-demos.sql` 加 `5MB` / `video/mp4` 限制与幂等；`mirror-demos.mjs` 改安全 key 解析、加 30s 超时、临时文件原子写、`Cache-Control: public, max-age=2592000` 并拦截 `sb_publishable_`；`keepalive.yml` 加 `--retry 3` 并建议接入外部 Cron 规避 60 天停用。
- **修改文件**：`schema.sql`、`storage-exercise-demos.sql`、`mirror-demos.mjs`、`keepalive.yml`
- **预计工作量**：0.5 人天 · **回归要求**：本地语法校验与 `keepalive` workflow 复查；SQL 需维护者在控制台执行并跑 `keepalive` 核验 HTTP 200。

---

## 五、P3 问题清单（长期产品体验与架构演进）

1. **P3-1 · IA 与体验微调（收敛 `TODO.md` 可选下一刀）**（约 1.5 人天）
   - 位置：`Auth.tsx:296-299`、`FeedbackDialog.tsx`、`Onboarding.tsx:368-425`、`Home.tsx:361-389, 444-450`、`Overview.tsx:223-247, 407`、`SettingsDialog.tsx:58-94`
   - 内容：登录文案区分新老用户；意见反馈主推复制+微信群、降级 `mailto`；引导第 2 步折叠运动与伤病；Tab 骨架屏替代 Spinner；「今日任务」加行动按钮、释放「我的蜕变」空态引导并将 CSV 导出内嵌进 `SettingsDialog`。
2. **P3-2 · 领域模型与资源加载演进**（约 1.5 人天）
   - 位置：`planEngine.ts`、`demos.ts`、`Nutrition.tsx`、`Home.tsx:107-116`、`public/wechat-group-qr.png`
   - 内容：统一跨器械/跨分化动作主名称（修饰语放 `note`）；营养计算升级为 Mifflin-St Jeor + 1200kcal 下限；多周停训恢复防暴涨；`demos.ts` 拆出轻索引与按需详表；压缩 `wechat-group-qr.png` 并加 `loading="lazy"`。
3. **P3-3 · 类型安全与生产人机风控上线**（约 1 人天 + 线上配置）
   - 位置：`app/tsconfig.app.json`、`app/src/lib/supabase.ts`、`TODO.md`
   - 内容：渐进开启 `noUncheckedIndexedAccess`、补 `Database` 泛型消除 `as unknown as` 强转；按「先前端后服务端」顺序激活线上 Turnstile 与速率限制，并执行 `npm run mirror:demos`。

---

## 六、第五阶段建议执行批次（待用户确认后开工）

> **开工前置动作**：创建独立分支 `feature/ai-product-review`，每批次遵守「读依赖 → 留基准截图 → 改码 → 单测 / lint / build / Playwright 回归 → 写实施日志 `08-implementation-log.md`」。

- **批次 1（P0 数据安全与稳定性热修，约 2.5 人天）**：`P0-1` + `P0-2` + `P0-3` + `P0-4` + `P0-5` + `P0-6`（彻底解决掉数据、串号、公式注入与运行时崩溃）。
- **批次 2（P1 核心产品逻辑与数据口径对齐，约 2.5 人天）**：`P1-1` + `P1-2` + `P1-3`（解决周数/完成度冲突、折叠锁死、动作替换重复、酸痛失效、引导错位）。
- **批次 3（P1 UI/UX 修复与视觉重验，约 2.5 人天）**：`P1-4` + `P1-5` + `P1-6`（解决 Tailwind 失效类、OTP 框、日历双点、390px 营养溢出/表格裁切、768px 拉伸、对比度与 RestTimer 遮挡）。
- **批次 4（P1 打包性能与 QA 门禁补全，约 4 人天）**：`P1-7` + `P1-8` + `P1-9`（修复分包、增强 Mock、补核心单测/E2E、`tsconfig.test.json` 与 CI）。
- **批次 5（P2 打磨与运维加固，按需推进）**：`P2-1` 至 `P2-7`。
