# FitUp UI/UX 设计师审查报告（02-uiux-review）

> 审查角色：UI/UX 设计师  
> 审查时间：2026-12-12  
> 审查方法：全量源码走查 + 检查 `app/dist/assets/*.css` 实际构建样式 + 对照 `docs/e2e-screenshots/` 既有 390/1440 深浅色截图 + WCAG 2.1 对比度数值核算。

---

## 一、确定问题（Confirmed Issues）

### UX-C1 · 日历同日「称重 + 每周反馈」双圆点 CSS `::after` 相互覆盖【P0】
- **位置**：`app/src/index.css:175-193`；`app/src/sections/BodyData.tsx:92-101`
- **证据**：`.rdp-dot-weigh::after` 与 `.rdp-dot-feedback::after` 共用同一元素的 `::after` 伪元素（前者 `left: calc(50% - 3px); background: #f97316`，后者 `left: calc(50% + 3px); background: #0ea5e9`）。产品在 `Overview.tsx:367` 明确引导周日同时称重和填反馈，当同一天同时命中两个 modifier 时，后者覆盖前者的定位和颜色，导致橙色称重点彻底消失。
- **改进方案**：将 `.rdp-dot-weigh` 改为 `::before`（左偏移）、`.rdp-dot-feedback` 保留 `::after`（右偏移），或通过自定义 `CalendarDayButton` 渲染独立圆点 `<span>` 并附带 `sr-only` 状态文本。
- **风险与工作量**：极低风险 · 极小工作量（<0.5 人天）。

### UX-C2 · Tailwind v3.4 环境混入 Tailwind v4 类名，导致报错红框、聚焦态与极光层打包后完全失效【P0】
- **位置**：`app/package.json:70`（`tailwindcss: ^3.4.19`）；`app/src/components/ui/input.tsx:13`；`textarea.tsx:10`；`dialog.tsx:70`；`calendar.tsx:77`；`toggle-group.tsx:37`；`WeeklyPlan.tsx:264`；`ExerciseDemoButton.tsx:215`；`Home.tsx:279`；`AppSplash.tsx:18`
- **实测证据**：直接检索 `app/dist/assets/index-BTW8-DqV.css`：`aria-invalid`、`outline-hidden`、`has-focus`、`field-sizing`、`h-4.5` 出现次数均为 **0**。其中 `Auth.tsx:321` 专门给邮箱输入框传了 `aria-invalid={showEmailError}`（注释明确要做「实时红框与提示」），实际打包后红框样式完全丢失；`h-4.5 w-4.5` 失效导致记组弹窗和示范入口的哑铃/播放图标退化为默认尺寸；`bg-emerald-400/8` 失效导致极光光斑隐身。
- **改进方案**：替换为 Tailwind v3.4 合法语法：`aria-invalid:` → `aria-[invalid=true]:`、`outline-hidden` → `outline-none`、`has-focus:` → `has-[:focus]:`、`h-4.5 w-4.5` → `h-[18px] w-[18px]`、`bg-emerald-400/8` → `bg-emerald-400/10` 或 `/[0.08]`；`toggle-group` 与 `textarea` 同步补齐等价样式。
- **风险与工作量**：极低风险 · 小工作量（0.5 人天）。

### UX-C3 · 多处高频核心组件未达 WCAG 2.1 AA 文本对比度标准（4.5:1 / 3:1）【P0】
- **位置与核算证据**：
  1. **浅色 `--primary`**：`app/src/index.css:14-15`（`173 80% 32%` + 白字 `#fff`）对比度仅 **3.80:1**（< 4.5:1），影响全部主按钮与主色链接文本。
  2. **深色 `--destructive` 文字**：`app/src/index.css:54`（`0 62% 45%`）在深色 `--card`（`200 18% 11%`）上用于 `SettingsDialog.tsx:97, 144` 的「危险区 / 删除账号」，对比度低至 **2.80:1**（可在 `docs/e2e-screenshots/2026-11-09/t4-settings-390-dark.png` 肉眼确认偏暗）。
  3. **`TodayHero` 渐变底白字**：`app/src/components/TodayHero.tsx:79, 105`（`from-teal-600 via-teal-500 to-emerald-500`）配 `text-white` / `text-white/90`，在 `teal-500` / `emerald-500` 上仅 **2.27:1 – 2.54:1**，进度环与周数文字对比度严重偏低。
  4. **`WeeklyPlan` 横幅与橙色控件**：L689 周日提示卡（`from-amber-500 to-orange-500` + `text-white/90`）低至 **1.99:1**；L715 进阶卡（`from-sky-500 to-indigo-500` + `text-white/90`）约 **2.51:1**；`bg-orange-500 text-white`（`WeeklyPlan.tsx:414, 825`、`ExerciseDemoButton.tsx:252`）仅 **2.80:1**。
  5. **`Auth` 底部辅助文字**：`Auth.tsx:434, 460`（`text-slate-500` 在 `#050b12` 上）为 **4.15:1**。
- **改进方案**：加深浅色 `--primary` 至 `173 82% 26%`（≥5.2:1）与 `--destructive` 至 `0 72% 48%`；深色危险文本使用 `text-red-400` 或分出文字/按钮 token；`TodayHero` 渐变改用 `from-teal-800 via-teal-700 to-emerald-700`（≥5.4:1）；`WeeklyPlan` 横幅加深至 `-700` 阶或改为浅底左色条语义卡；橙色实心按钮/徽标改 `bg-orange-600` / `bg-orange-700`；`Auth` 底部改用 `text-slate-400`。
- **风险与工作量**：低风险 · 小工作量（0.5 人天，改后需重采视觉截图）。

### UX-C4 · `Auth` 6 格验证码第 2–6 格缺失左边框，且多处自定义按钮与隐藏单选框无焦点可见态【P1】
- **位置**：`app/src/pages/Auth.tsx:373-379` + `app/src/components/ui/input-otp.tsx:52`；`app/src/pages/Onboarding.tsx:356-363`；`TodayHero.tsx:92`、`RestTimer.tsx:91`、`WeeklyPlan.tsx:731, 778, 811, 904, 933, 944`、`Overview.tsx:373, 384`
- **代码证据**：`InputOTPSlot` 默认使用 `border-y border-r first:border-l`，`Auth.tsx:373` 用 `gap-2` 拉开格距但 L378 只加了 `border-white/15` 未补左边框，导致第 2–6 格左侧开口；`Onboarding.tsx:360` 将器械 `RadioGroupItem` 设 `sr-only`，外层 `<label>` 未配 `has-[:focus-visible]:ring-2`；原生 `<button>` 未设 `focus-visible` 环（且 `WeeklyPlan.tsx:811` 卡片头部处于 `overflow-hidden` 容器内易裁切默认外轮廓）。
- **改进方案**：`Auth.tsx:378` 补 `border`；`Onboarding.tsx:358` 加 `has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring`；为全部自定义 `<button>` 补 `focus-visible:ring-2`（卡片内用 `focus-visible:ring-inset`）。
- **风险与工作量**：极低风险 · 小工作量（0.5 人天）。

### UX-C5 · `TodayHero` 放在 `<TabsList>` 上方，切换 Tab 触发 ~300px 纵向跳动【P1】
- **位置**：`app/src/pages/Home.tsx:414-441`；`app/src/components/TodayHero.tsx:77-102`
- **证据**：`TodayHero` 在 `today` 下高约 260–380px，切到 `plan`/`data` 时变为 ~64px 的 compact 条。由于 `<TabsList>` 位于 `TodayHero` 下方，用户点击「计划 / 数据」Tab 的瞬间，Tab 栏自身纵向向上瞬移 200px+，破坏控件空间稳定性，在 `plan` 页还与双色横幅叠加形成多层色块（见 `docs/e2e-screenshots/2026-11-10/t7a-offline-banner-390-light.png`）。
- **改进方案**：将 `<TabsList>` 固定在 `<main>` 顶部（sticky header 之下），把完整版 `TodayHero` 放进 `<TabsContent value="today">` 内，保持 3 个 Tab 切换时导航栏 Y 轴位置恒定。
- **风险与工作量**：低风险 · 小工作量（0.5 人天，需同步检查是否有 E2E/截图锚点受影响）。

### UX-C6 · 移动端触控热区广泛低于 44px，且悬浮 `RestTimer` 遮挡底部操作栏【P1】
- **位置与证据**：
  - 低于 44px 的训练高频热区：`WeeklyPlan.tsx:850` 顺延按钮 `h-7 w-7`（28px，紧邻折叠标题且无确认）；`ExerciseDemoButton.tsx:211` 示范按钮 `h-7 w-7`（28px）；`RestTimer.tsx:95, 110` 预设与关闭按钮（高约 24–28px）；`TodayHero.tsx:95` compact CTA（~28px）；`Overview.tsx:191` 身高框 `h-7`（28px）；`calendar.tsx:36` `--cell-size: 2.25rem`（36px）。
  - 遮挡问题：`RestTimer.tsx:80` 固定在 `bottom-4 z-50`（占高 ~68px），而 `Home.tsx:391` `<main>` 底部仅 `py-5`（20px）。截图 `t7a-offline-banner-390-light.png` 实证 `RestTimer` 直接盖住页面底端按钮，且与 Dialog 共用 `z-50`、未适配 `env(safe-area-inset-bottom)`、无最大宽度限制。
- **改进方案**：训练高频图标按钮扩至 `h-10 w-10`/`h-11 w-11`（或透明扩区伪元素），`顺延今日训练` 增加轻确认或撤销；`RestTimer` 改为 `z-40`、`max-w-[calc(100vw-1.5rem)]`、`bottom-[max(1rem,env(safe-area-inset-bottom))]`，`<main>` 增加 `pb-24` 安全留白。
- **风险与工作量**：极低风险 · 小工作量（0.5 人天）。

### UX-C7 · 390px 移动端表格裁切与表单挤压、768px/1440px 网格拉伸与弹窗内挤压【P1】
- **位置与证据**：
  1. `BodyData.tsx:340-367` + `table.tsx`: 在 `t9-data-chart-390-light.png` 中 390px 下历史表右侧 `BMI` 与「删除」按钮被裁出视口，且无滑动提示；`BodyData.tsx:192, 200-245` 标题缺 `flex-wrap`、硬编码 `w-40 / w-28` 折行不齐。
  2. `Nutrition.tsx:112-129` 表格在 390px 弹窗内因 `whitespace-nowrap` 出现横向滚动条。
  3. `Overview.tsx:164-185`（在 `t8-today-390-light.png` 可见）3 栏卡第 3 格 `BMI（正 / 常）` 折行断词。
  4. `WeeklyPlan.tsx:317, 335, 373` 记组弹窗末列 `2.5rem`（40px）包着 `h-11 w-11`（44px）删除按钮溢出 4px。
  5. `WeeklyPlan.tsx:790` `grid gap-4 md:grid-cols-2` 缺少 `items-start`，平板/桌面端同行有一张展开、一张折叠时，折叠卡片被强行拉高至 400px+ 大片空白。
  6. `Home.tsx:500` + `Feedback.tsx:128, 176` 弹窗内嵌 `md:grid-cols-2` 再嵌套 `grid-cols-2`，768px 下下拉框宽仅 ~140px 且双栏不等高留白大。
- **改进方案**：390px 下历史体重改紧凑卡片行（或明显可滑动提示）；`Nutrition` 小贴士列允许换行；`WeeklyPlan.tsx:790` 补 `items-start`；`Feedback` 弹窗改单栏流式排布；记组网格末列改为 `2.75rem`。
- **风险与工作量**：低风险 · 中工作量（1 人天）。

### UX-C8 · `SettingsDialog` 打开即全选只读邮箱；ARIA 语义与 `90dvh`/关闭按钮避让不统一【P1】
- **位置**：`app/src/components/SettingsDialog.tsx:79-81`；`app/src/sections/BodyData.tsx:360`；`app/src/components/ExerciseDemoButton.tsx:208, 218, 220`；`app/src/sections/Overview.tsx:425`；`app/src/pages/Home.tsx:500, 532`；`app/src/components/ui/dialog.tsx:85`
- **证据**：`t4-settings-390-dark.png` 实证打开「设置」即聚焦全选 `readOnly` 邮箱造成亮青选中块；`BodyData.tsx:360` 删除按钮无 `aria-label`、`ExerciseDemoButton.tsx:208` 只有 `title` 无 `aria-label`、`Onboarding`/`Feedback` 多组表单缺 `htmlFor`；`ExerciseDemoButton` 与 `Overview` 重定制弹窗仍用 `max-h-[90vh]`（非 `90dvh`）；`Home.tsx:532` `Nutrition` 弹窗无顶部留白导致右上角关闭按钮压住第 3 张卡片；`dialog.tsx:85` 默认居中标题与全站左对齐表单不统一。
- **改进方案**：设置邮箱改只读展示文本块（或 `tabIndex={-1}`）；补全 `aria-label`/`htmlFor`/`role="alert"`；统一 `max-h-[90dvh]`、`text-left` 弹窗标题及顶部关闭按钮避让 `pr-8`。
- **风险与工作量**：极低风险 · 小工作量（0.5 人天）。

### UX-C9 · `ExerciseDemoButton` 视角角标压挡视频播放控件，且失败后无重试入口【P2】
- **位置**：`app/src/components/ExerciseDemoButton.tsx:140-144, 155, 180`
- **证据**：`<span className="absolute bottom-1.5 left-1.5 ...">{label}</span>` 恰好盖在 `<video controls>` 左下角原生播放/暂停按钮上方；弱网加载失败后仅显示静态 `加载失败`，必须重开整个弹窗才能重试。
- **改进方案**：角标移至 `top-1.5 left-1.5`；`failed` 态增加「点击重试」按钮；为 `AnimatedImg` 增加暂停/单帧对比按钮。
- **风险与工作量**：极低风险 · 极小工作量（<0.5 人天）。

### UX-C10 · `prefers-reduced-motion` 覆盖不全【P2】
- **位置**：`app/src/index.css:163-173`；`app/src/components/RestTimer.tsx:85`；`app/src/components/AppSplash.tsx:24`；`app/src/sections/WeeklyPlan.tsx:594`；`app/src/components/ExerciseDemoButton.tsx:37, 151`
- **证据**：`index.css` 媒体查询漏掉了 `animate-pulse`、`tailwindcss-animate` 弹窗入场动画；`scrollIntoView({ behavior: 'smooth' })` 与 900ms 切帧 `AnimatedImg` 未响应系统减少动效偏好。
- **改进方案**：在 `prefers-reduced-motion: reduce` 规则中补充抑制常规脉冲与过渡；`scrollIntoView` 根据 `matchMedia` 切换 `'auto'` / `'smooth'`。
- **风险与工作量**：极低风险 · 极小工作量（<0.5 人天）。

---

## 二、潜在风险（Potential Risks）

1. **UX-R1 · 视觉风格在 Auth / Splash / 主界面间割裂**：`Auth` 固定 `.dark` 深空霓虹，浅色系统用户登录后瞬间切为纯白 `AppSplash` / `Onboarding`；主界面内同时存在 6 套高饱和色系，周日「计划」页极易同时堆积绿 Hero + 蓝紫进阶卡 + 橙黄周日卡 + 橙框今日卡。（`Auth.tsx:268`、`WeeklyPlan.tsx:689, 715`）
2. **UX-R2 · `BodyData` 图表右侧留白与移动端 Tooltip 粘滞**：`BodyData.tsx:303-307` 左 `YAxis` 用 `margin.left: -12` 而右 `YAxis` 走默认宽度，390px 下左右视觉不对称且 `XAxis` 未设 `minTickGap`。（`BodyData.tsx:303-320`）
3. **UX-R3 · `TransformationDialog` 海报极值换行**：390px 下海报 3 栏格子内宽仅 ~66px，两位数变化（如 `-12.50 kg`）可能折行；`weekPRs` 行缺少 `truncate`。（`TransformationDialog.tsx:70-84, 195-201`）
4. **UX-R4 · 离线横幅直接暴露英文 `TypeError: Failed to fetch`**：`Home.tsx:400` 直接渲染 `loadError` 原文（已在 `t7a-offline-banner-390-light.png` 实证），对普通中文用户不友好，宜转为中文可读网络提示并折叠技术细节。
5. **UX-R5 · 记组弹窗误触遮罩直接丢弃草稿**：`WeeklyPlan.tsx:162, 258` 记组编辑了多组数据后，若手指误触遮罩或手机右滑返回会无提示全部丢失，建议仅在已编辑（dirty）时做一次轻确认。

---

## 三、优化建议（Optimization Suggestions）

1. **UX-O1 · 减少「今日」Tab 与 Hero 的信息重复并增加行动点**：`Overview.tsx:164-247` 的「今日任务」卡增加直达「去打卡 / 记组」按钮；把低频「身高」移入「数据」Tab 或收进次级文本，改为「快速记体重」跳转入口。（中工作量）
2. **UX-O2 · 解放「我的蜕变」空态并消除设置→CSV 二次弹窗跳转**：`Overview.tsx:407` 保留可见入口利用 `TransformationDialog.tsx:161-166` 已有空态显示解锁倒计时；将 3 个 CSV 导出按钮直接内嵌于 `SettingsDialog.tsx:84-94` 数据区折叠块，操作不断链。（低–中工作量）
3. **UX-O3 · 简化「计划」页双横幅视觉噪音**：把周日提醒与进阶说明收敛为浅底左色条语义卡片，让主按钮 `TodayHero` 与今日日卡成为页面唯一强焦点。（低工作量）
