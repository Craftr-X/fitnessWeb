# FitUp 浏览器真实体验与端到端实测报告（06-browser-experience）

> 测试时间：2026-12-12  
> 测试引擎：Playwright `1.65.0`（Chromium）  
> 运行环境：`vite` dev server (`http://127.0.0.1:3100`) + 本地替身 `app/e2e/mock-supabase.mjs` (`http://127.0.0.1:54321`)  
> 视口矩阵：`1440×900`（桌面）、`768×1024`（平板）、`390×844`（手机） × 浅色（`light`）/ 深色（`dark`）  
> 截图目录：`docs/ai-review/screenshots/`（共 28 张实机截图）

---

## 一、自动化基准与环境说明

### 1.1 已有端到端套件实测结果
- **`npm run test:e2e`（`@smoke`）**：**4 / 4 通过**（8.9s）
- **`npm run test:offline`（`@offline`）**：**3 / 3 通过**（25.0s）
- **控制台与页面异常**：整个 11 项功能走查期间，`console.error` = **0**，`pageerror` = **0**。
- **失败网络请求观测**：在打开动作示范弹窗时，前端优先请求本地 mock Supabase Storage（`http://127.0.0.1:54321/storage/v1/object/public/exercise-demos/videos/male-Cardio-cardio-jumping-jacks-front.mp4` 及 `-side.mp4`），因 `mock-supabase.mjs` 未实现 `/storage/v1/` 路由而报 `net::ERR_BLOCKED_BY_ORB`，随后回退请求 MuscleWiki 原链。

### 1.2 受阻项目标记（真实 Supabase 后端联调）
- **受阻原因**：仓库内无 `app/.env.local` 与独立测试 Supabase 项目凭据，未提供专用测试邮箱收信与 Cloudflare Turnstile 测试开关。
- **未能在真实线上/测试 Supabase 验证的项目**：真实 6 位 OTP 邮件投递与时效、Cloudflare Turnstile 人机挑战实时校验、真实 Postgres RLS 拒绝响应（401/403）、真实 Supabase Storage 视频加载速度与 CORS 响应。上述功能逻辑已通过源码审查与本地 mock 验证，真实后端链路待测试环境凭据就绪后补测。

---

## 二、全模块浏览器体验实测记录

### 1. 登录和注册
- **页面路径**：`/#/`（未登录态渲染 `Auth`）
- **测试环境**：`1440×900` & `390×844` · 深色（Auth 固定 `.dark`）
- **操作步骤**：
  1. 在邮箱框输入非法格式 `invalid-email`，观察边框与报错文本；
  2. 输入测试邮箱 `review-<ts>@example.com`，点「发送验证码」进入 OTP 步骤，检查 6 个格子的边框；
  3. 点「← 换个邮箱」，填入另一个邮箱 `other-...` 点「发送验证码」。
- **实际结果**：
  1. 输入框虽设置 `aria-invalid="true"` 且下方显示红色报错文案，但计算样式 `borderColor` 仍为青绿色 `rgb(39, 190, 170)`（红框未生效，因为 Tailwind v3.4 不编译 `aria-invalid:`）；
  2. 6 格验证码框的 `borderLeftWidth` 实测为 `["1px", "0px", "0px", "0px", "0px", "0px"]`，第 2–6 格左侧缺失边框；
  3. 换另一个邮箱立即点击发送时，被全局 60s 冷却拦截并提示「请等待 X 秒后再试」；
  4. 390px 下底部「收不到验证码？点这里反馈」按钮热区仅 `144×16px`。
- **问题截图**：
  - [01-auth-email-390-dark.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/01-auth-email-390-dark.png)
  - [02-auth-otp-390-dark.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/02-auth-otp-390-dark.png)
- **预期结果**：非法邮箱输入框边框应明显变红；6 个 OTP 输入框四边均有完整边框；更换新邮箱应允许立即发送验证码（仅限制同邮箱重发）。

---

### 2. 新用户引导
- **页面路径**：`/#/`（登录后 `onboarded !== true`）
- **测试环境**：`390×844` & `768×1024` · 浅色
- **操作步骤**：
  1. 在第 1 步清空「年龄」输入框 `#ob-age`，直接点击「先看计划」；
  2. 回到引导填写正常基础信息，进入第 2 步选择「哑铃」，点击「生成我的计划」→「开始第 1 周」。
- **实际结果**：
  1. 清空年龄后点击「先看计划」，**未弹出任何校验报错**，直接进入「你的第 1 周计划已准备好」预览卡（`quickPreviewOpenedWithEmptyAge: true`），且实心主按钮是「开始第 1 周」（默认按增肌+徒手生成）；
  2. 第 2 步在 `768×1024` 下表单整洁无横向溢出，但伤病标签 `肩` 按钮宽仅 `39×36px`，器械单选框聚焦无可见轮廓。
- **问题截图**：
  - [03-onboarding-step1-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/03-onboarding-step1-390-light.png)
  - [03-onboarding-step2-768-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/03-onboarding-step2-768-light.png)
- **预期结果**：「先看计划」应先校验年龄/身高/体重有效性，防止 `NaN` 流入画像，且快速预览的主 CTA 应引导完善偏好（目标/器械）。

---

### 3. 首页与今日训练跳转
- **页面路径**：`#/today`
- **测试环境**：`1440×900` / `768×1024` / `390×844` · 浅色 & 深色
- **操作步骤**：
  1. 分别在 1440 / 768 / 390 深浅色下查看「今日」页；
  2. 记录 390px 下 `<TabsList>` 顶部距视口距离，点击 `TodayHero` 主按钮（周六休息日显示「去练周一·推 →」）。
- **实际结果**：
  1. **同屏重复与断词**：`TodayHero` 与下方「身体数据」卡重复展示体重 `60.00`；390px 浅色下 `BMI（正常）` 字样视觉偏挤，桌面/手机渐变绿英雄卡白字对比度偏低；
  2. **休息日导向过去日期**：周六实测时主 CTA 提示「去练周一·推」，引导去练已过去的本周一；
  3. **Tab 栏大幅跳动**：点击 Hero 按钮切换至 `#/plan` 前，`<TabsList>` 位于 `top: 430px`，切换后随 `TodayHero` 收缩为 compact 条且页面滚动定位，`<TabsList>` 瞬移至 `top: -8px`（相对文档流上移 ~300px）；
  4. **热区偏小**：「查看全部 5 条提醒」按钮高仅 `16px`，`ThemeToggle` 与菜单按钮为 `36×36px`。
- **问题截图**：
  - [04-today-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/04-today-390-light.png)
  - [04-today-1440-dark.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/04-today-1440-dark.png)
- **预期结果**：「今日」Tab 导航位置稳定不跳动；「今日任务」卡提供快捷行动；周六/周日新用户 CTA 合理引导而非回指 5 天前。

---

### 4. 训练计划
- **页面路径**：`#/plan`
- **测试环境**：`1440×900` / `768×1024` / `390×844` · 浅色 & 深色
- **操作步骤**：
  1. 从 `TodayHero` 跳转进入 `#/plan`（`focusToken > 0`），连续两次点击已展开的「周一」卡片标题试图收起它；
  2. 在 `768×1024` 与 `1440×900` 查看两列网格日卡高度；
  3. 点击动作示范按钮查看「热身：开合跳 + 目标肌群动态拉伸」。
- **实际结果**：
  1. **目标日卡锁死无法折叠**：`beforeExpanded: "true"` → 第 1 次点击后 `"true"` → 第 2 次点击后仍为 `"true"`；
  2. **折叠日卡被拉出大片空白**：`768×1024` 实测同行左侧「周一（`fitup-day-0`）」展开高 **`592px`**，右侧已折叠的「周二（`fitup-day-1`）」高度也被 CSS Grid 强行拉至 **`592px`**（下端超 500px 全白空框）；
  3. **动作示范角标压挡控件**：弹窗内左下角 `正面` 标签压在 `<video controls>` 原生播放按钮上，右上角关闭 `×` 与 `初级` 徽标挨得过近。
- **问题截图**：
  - [05-plan-tablet-768-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/05-plan-tablet-768-light.png)
  - [06-plan-demo-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/06-plan-demo-390-light.png)
- **预期结果**：点击已展开的聚焦日卡应能正常折叠；两列网格应顶部对齐（`items-start`），折叠卡片保持紧凑高度；示范角标不遮挡视频播放键。

---

### 5. 动作替换
- **页面路径**：`#/plan`（点击「为哑铃卧推更换动作」图标）
- **测试环境**：`390×844` · 浅色
- **操作步骤**：打开「哑铃卧推」的动作替换弹窗，对比候选列表与周一已有动作列表。
- **实际结果**：
  1. 替换图标热区仅 `36×34px`；
  2. 弹窗列出的两个候选动作——`哑铃肩上推举` 与 `哑铃三头臂屈伸`——**全都是当天（周一）已经在练的动作**。点击替换后周一同时出现两个「哑铃肩上推举」。
- **问题截图**：
  - [06-plan-swap-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/06-plan-swap-390-light.png)
- **预期结果**：替换候选池应排除当日已有的所有训练动作，提供真正不同的平替动作。

---

### 6. 训练打卡、记组与休息计时器
- **页面路径**：`#/plan`（点击「记录重量」）
- **测试环境**：`390×844` · 浅色 & 深色
- **操作步骤**：
  1. 首次打开「哑铃卧推」记组弹窗，检查输入框初始值；
  2. 填入 `20 kg × 10 次` 点「完成」，观察自动打卡与悬浮计时器；
  3. 滚到 `#/plan` 页面最底部观察计时器遮挡情况。
- **实际结果**：
  1. 首次打开时 6 个数字框全部预填为真实值 `"0"`（`["0","0","0","0","0","0"]`），盖住了 `placeholder` 提示，手机上需先退格删除 `0` 才能填数；
  2. 保存后自动完成打卡并弹出悬浮 `RestTimer`（倒计时 `1:15`），但预设按钮 `60s/75s/90s/120s` 仅 **`33×20px`**；
  3. `RestTimer` 在 `390×844` 滚到页面最底端时直接压住最后一张「周日」卡片（且在之后打开全屏弹层如反馈/营养/蜕变时依然浮在最上层底部）。
- **问题截图**：
  - [06-plan-setlog-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/06-plan-setlog-390-light.png)
  - [05-plan-mobile-390-dark.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/05-plan-mobile-390-dark.png)
- **预期结果**：无历史记录时输入框初始为空露出 `placeholder`；`<main>` 底部有充足留白且计时器预设按钮触控热区合理、层级低于模态 Dialog。

---

### 7. 训练历史与身体数据
- **页面路径**：`#/data`
- **测试环境**：`1440×900` / `768×1024` / `390×844` · 浅色 & 深色
- **操作步骤**：
  1. 录入 3 天前（`60.8kg / 18.2%`）与今天（`61.2kg / 18.0%`）的体重/体脂，并在今天提交 1 条每周反馈；
  2. 检查「训练日历」今天（12 日）的标记点；
  3. 在 `390×844` 查看趋势图与「历史记录」表格。
- **实际结果**：
  1. **日历双圆点丢失**：12 日同时拥有 `.rdp-dot-weigh` 与 `.rdp-dot-feedback` 类，但计算样式 `::before` 为 `none`，`::after` 为蓝色 `rgb(14, 165, 233)`，**称重橙点被反馈蓝点完全覆盖消失**（而只有称重的 9 日正常显示橙点）；
  2. **390px 历史表右半部被裁切**：`390×844` 下表格在 `体脂 (%)` 处被直接截断，右侧 `BMI` 列和 `删除` 按钮完全看不见，且被底部 `RestTimer` 遮挡末行；
  3. 趋势图在 3 视口均能正确渲染，但「近 7 天 / 近 30 天 / 全部」按钮高仅 `32px`。
- **问题截图**：
  - [07-data-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/07-data-390-light.png)
  - [07-data-table-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/07-data-table-390-light.png)
- **预期结果**：同一天兼有称重和反馈时应并排显示橙、蓝双点；390px 下历史记录应能无截断查看所有字段并方便点击删除。

---

### 8. 每周反馈、营养建议与我的蜕变
- **页面路径**：弹层（从 `#/today` 触发）
- **测试环境**：`768×1024` / `1440×900` / `390×844` · 浅色 & 深色
- **操作步骤**：
  1. 在 `768×1024` 打开「每周反馈」弹层并提交保存；
  2. 在 `390×844` 与 `1440×900` 打开「营养建议」弹层；
  3. 在 `#/plan` 连续两次「提前进入下周」至第 4 周后，回 `#/today` 打开「我的蜕变」弹层。
- **实际结果**：
  1. **每周反馈（768px）**：弹窗内 `md:grid-cols-2` 导致右侧两卡下方留出空白，左侧「平均睡眠 / 饮食」并排偏窄，右上角关闭 `×` 压在粉色「复制反馈摘要」卡片顶角；
  2. **营养建议（390px 严重横向溢出）**：实测 `dialog-content` `scrollW = 518px > clientW = 356px`！`常见高蛋白食物速查` 表格强制 `whitespace-nowrap` 撑爆了整个 390px 弹窗容器，连带上方 3 张 KPI 卡片向右越界裁切；`1440×900` 下关闭 `×` 压住饮水卡片右上角；
  3. **我的蜕变（第 4 周）**：仅提交过第 1 周反馈时，第 4 周界面打开蜕变报告，大标题与卡片均显示 **`已坚持 1 周`**（而非第 4 周），与顶部「第 4 周」徽标冲突。
- **问题截图**：
  - [08-feedback-768-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/08-feedback-768-light.png)
  - [09-nutrition-390-light.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/09-nutrition-390-light.png)
  - [09-nutrition-1440-dark.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/09-nutrition-1440-dark.png)
  - [11-transformation-390-dark.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/11-transformation-390-dark.png)
- **预期结果**：390px 营养建议弹层无横向溢出，所有文本清晰可见；弹层关闭按钮不压挡内容；蜕变周数口径与计划周数对齐。

---

### 9. 设置
- **页面路径**：页头菜单 → 设置弹层
- **测试环境**：`390×844` 深色 & `1440×900` 浅色
- **操作步骤**：打开「设置」弹层，检查初始焦点及深色模式危险区可读性。
- **实际结果**：
  1. 打开瞬间焦点自动落入只读 `#settings-email` 输入框并全选整行邮箱（亮青色选区贯穿全文）；
  2. 深色模式下「危险区」标题与「删除账号与全部数据」暗红字在深墨底上对比度偏低。
- **问题截图**：
  - [10-settings-390-dark.png](file:///Users/1024/ai-coding-projects/fitnessWeb/docs/ai-review/screenshots/10-settings-390-dark.png)
- **预期结果**：只读邮箱不抢占焦点全选；深色模式下危险区文字保持高对比度清晰可辨。
