<div align="center">

<img src="app/public/favicon.svg" alt="FitUp Logo" width="96" height="96" />

# FitUp 健身计划

**你的私人 AI 健身教练 —— 个性化训练计划、每日打卡、身体数据追踪、每周反馈与营养建议**

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![CI](https://github.com/Craftr-X/fitnessWeb/actions/workflows/ci.yml/badge.svg)](https://github.com/Craftr-X/fitnessWeb/actions/workflows/ci.yml)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![Supabase](https://img.shields.io/badge/Supabase-Backend-3FCF8E?logo=supabase&logoColor=white)](https://supabase.com)
[![Tests](https://img.shields.io/badge/Tests-750%20passed-brightgreen)](#-常用命令)

[功能特性](#-功能特性) · [应用截图](#-应用截图) · [快速开始](#-快速开始) · [部署](#-部署) · [项目结构](#-项目结构) · [更新日志](#-更新日志)

</div>

---

新用户通过**邮箱验证码**免密登录后，经引导流程采集身体画像（目标、器械、频率、专项运动、伤病等），计划引擎自动生成**匹配你的一周训练计划**，并随每周反馈持续进阶调整。

<div align="center">
  <img src="docs/promo/09-overview-desktop.png" alt="FitUp 总览页" width="900" />
</div>

## ✨ 功能特性

- 🔐 **邮箱验证码登录** — passwordless，无需记忆密码
- 🎯 **个性化计划引擎** — 按目标（增肌/减脂/塑形/保持）、器械、训练频率、专项运动、伤病生成差异化一周计划；填了专项运动时力量日最多 5 天，保留运动日与周日复盘
- 📈 **渐进超负荷** — 计划随周数自动进阶，并根据上周反馈难度动态调节
- 🔁 **动作替换** — 某个动作不想练？一键换成同肌群、同器械、避开伤病的平替，组数次数按当周进度换算，替换后自动清理该动作打卡、保留历史重量记录
- 🧭 **引导计划预览** — 新用户采集画像后先预览首周计划，再开始使用
- 🌅 **休息日不空落** — 周中打开若今天是休息日，主 CTA 指向本周下次训练日，并滚到对应日卡
- ⏭️ **今日训练顺延** — 今天练不了，一键把训练日换到下一个休息日（自动清理两天的错位打卡）
- ✏️ **调整本周的课** — 本周内加 / 删动作、改组数（1–6 组）、把课挪到别的日子（含周日），训练中也能换动作；只改本周，沿用本周计划时会一起带走，已打卡的动作和训练日不会被静默改动
- 🧘 **首周不催收尾** — 完成度不足 50% 时收起「完成本周 / 沿用」大按钮；计划默认只展开今天（休息日再展开下次训练）
- ✅ **打卡 + 记组** — 逐动作勾选；也可以只记重量/次数，保存后自动打卡，省掉再点一次的重复操作
- ⚖️ **身体数据追踪** — 体重/体脂记录与趋势图
- 🔄 **每周反馈** — 完成度按本周真实打卡自动计算（休息日不计入），难度、酸痛、睡眠、饮食手填；草稿提升到页面层，关闭弹层不丢输入，反馈驱动下周调整
- ⏱️ **组间休息计时器** — 记完一组自动倒计时，切页不中断，结束三连音 + 手机振动
- 📅 **训练日历** — 打卡、称重、反馈按月回看（中文月历）
- 🍗 **营养建议** — 按体重目标计算热量盈余/缺口与蛋白质摄入，从今日页一键打开
- 🧭 **三个一级入口** — 今日 / 计划 / 数据，路由化（`#/today`、`#/plan`、`#/data`）：刷新保持、返回键在 Tab 间回退
- 🔒 **用户数据隔离** — Supabase RLS 行级安全，每个用户只能访问自己的数据
- 📶 **离线 / 弱网不丢数据** — 云端读取失败期间，打卡 / 记组 / 体重 / 反馈仍写入本机缓存并标记待同步，刷新不丢；联网或点「重试」时整份重推，横幅显示待同步条数；读写加 8 秒超时，不会卡在启动页（页面本身仍需联网加载，应用壳离线未做）
- 📤 **数据可携带 / 可删除** — 设置弹层里可导出全部个人数据、自助删除账号（合规）；删除需原样输入登录邮箱确认，删除前检查未同步数据，失败即中止
- 📊 **CSV 导出** — 体重（含体脂 / BMI）、训练记录（按组展开，最多保留每个动作最近 30 次）、本周打卡三张表，UTF-8 BOM + CRLF，Excel 直开不乱码
- 💬 **意见反馈表单** — 反馈内容（≤500 字）+ 可选联系方式，满 5 字即可一键复制进微信群（二维码默认直达），`mailto` 降级为次级邮件入口，不经任何服务器
- ♻️ **跨周自动续期** — 进入新自然周自动生成新计划，多周未打开可一次性补齐
- ✨ **界面打磨** — 今日页完成度只保留一处、关键提醒 5 条默认收为 2 条、深浅色小字统一可读性、空值补说明、动作示范视频加首帧 `poster`、移动端删除热区 44px
- 🌙 **现代前端体验** — 暗色模式、路由懒加载、移动端自适应；首屏 gzip ≈ 237KB（2026-11-04 基线）

## 📸 应用截图

### 桌面端

<div align="center">
  <img src="docs/promo/10-plan-desktop.png" alt="每周计划" width="49%" />
  <img src="docs/promo/11-data-desktop.png" alt="数据记录" width="49%" />
  <img src="docs/promo/12-feedback-desktop.png" alt="每周反馈（弹层）" width="49%" />
  <img src="docs/promo/13-nutrition-desktop.png" alt="营养建议（弹层）" width="49%" />
</div>

### 移动端

<div align="center">
  <img src="docs/promo/04-overview-mobile.png" alt="今日" width="19%" />
  <img src="docs/promo/05-plan-mobile.png" alt="每周计划" width="19%" />
  <img src="docs/promo/06-data-mobile.png" alt="数据记录" width="19%" />
  <img src="docs/promo/07-feedback-mobile.png" alt="每周反馈（弹层）" width="19%" />
  <img src="docs/promo/08-nutrition-mobile.png" alt="营养建议（弹层）" width="19%" />
</div>

<details>
<summary>界面迭代对比（2026-11-10 · T8 打磨前后，点击展开）</summary>

「今日」页 1440px 浅色主题，**左为打磨前、右为打磨后**：进度卡去掉与英雄卡重复的大号 `%` / `已打卡 x/y` / 进度条并改名「本周 vs 上周」，关键提醒由 5 条收为 2 条 + 展开入口，卡片明显变短。

<div align="center">
  <img src="docs/e2e-screenshots/2026-11-10-ui/before/t8-today-1440-light.png" alt="T8 打磨前" width="49%" />
  <img src="docs/e2e-screenshots/2026-11-10-ui/after/t8-today-1440-light.png" alt="T8 打磨后" width="49%" />
</div>

> 这两张是 dev server + mock 数据下的 Chromium 截图，用于展示布局变化而非真实数据；完整 390 / 1440 × 深浅色前后对比与展开态见 [`docs/e2e-screenshots/2026-11-10-ui/`](docs/e2e-screenshots/2026-11-10-ui/)。

</details>

## 🛠 技术栈

| 类别 | 技术 |
|---|---|
| 框架 | React 19、React Router 7 |
| 构建 | Vite 7、TypeScript 5.9 |
| 样式 | Tailwind CSS 3、shadcn/ui（Radix UI） |
| 后端 | Supabase（Auth + Postgres + RLS） |
| 可视化 | Recharts（懒加载，只在数据页下载） |
| 测试 | Vitest + Testing Library（750 个单元测试）；Playwright（10 条冒烟 + 6 条离线 + 16 条视觉，真实 Chromium + 本地 mock 后端） |
| CI/CD | GitHub Actions：`check`（lint + test:types + test + build）→ `e2e`（PR 与 main push/dispatch 均跑 `@smoke × 3 + @offline` 并阻断部署）→ Pages 部署；Supabase 每 6 小时心跳保活 |

## 🚀 快速开始

**前置要求**：Node.js 18+，一个 [Supabase](https://supabase.com) 项目。

```bash
# 1. 克隆仓库
git clone https://github.com/Craftr-X/fitnessWeb.git
cd fitnessWeb/app

# 2. 安装依赖
npm install

# 3. 配置环境变量（填入你的 Supabase 凭据）
cp .env.example .env.local

# 4. 启动开发服务器
npm run dev   # http://localhost:3000
```

Supabase 配置（建表 + RLS + Auth）详见 [`app/README.md`](app/README.md)，建表 SQL 在 [`app/supabase/schema.sql`](app/supabase/schema.sql)。

## 📋 常用命令

```bash
cd app
npm run dev          # 开发服务器（http://localhost:3000）
npm run build        # 类型检查 + 生产构建
npm run test         # 单元测试（750 个）
npm run test:types   # 测试代码 TypeScript 类型检查（tsconfig.test.json）
npm run test:e2e     # Playwright 冒烟（10 条，真实 Chromium + 本地 mock 后端）
npm run test:offline # 弱网 / 离线端到端（6 条，含故障注入与 503 重试）
npm run test:visual  # 生成弹层 / 离线横幅 / UI 前后对比的 390/1440 深浅色截图留档
npm run lint         # ESLint
```

端到端用例在 `app/e2e/`，运行时由 Playwright 自动起两个服务：3100 端口的 dev server 与 54321 端口的本地 mock Supabase（**不写入真实后端**）；截图留档 `docs/e2e-screenshots/`。普通 `npm run dev` 仍是 3000 端口。

## 📦 部署

推送到 `main` 分支后，GitHub Actions 自动构建并部署到 GitHub Pages。完整部署步骤（含 Supabase SMTP / OTP 邮件配置）见 [`DEPLOY.example.md`](DEPLOY.example.md)。

线上后端为 Supabase 免费版：过去一周「数据库活动」不足会被自动暂停（门槛未公开，官方不保证；暂停后线上登录报 `Failed to fetch`）。仓库内置每 6 小时保活任务 [`keepalive.yml`](.github/workflows/keepalive.yml)，用 anon key 往心跳表 `keepalive_ping` 真实写入一行来制造数据库活动——这只是提高概率，不是保证；**Supabase 暂停前约一周发来的预警邮件才是真正的拦截信号，收到后打开一次 Dashboard 即可**。首次使用需先在 SQL Editor 执行 [`app/supabase/schema.sql`](app/supabase/schema.sql) 末尾的心跳表段；若项目已被暂停，到 Dashboard 点 Resume、执行该 SQL 段后手动跑一次 Keep-alive 验证即可。

## 📂 项目结构

```
fitnessWeb/
├── app/                      # 前端应用
│   ├── src/
│   │   ├── lib/              # 核心逻辑（store 同步、planEngine、supabase、exportCsv、account）
│   │   ├── pages/            # 页面（Home、Auth、Onboarding）
│   │   ├── sections/         # 一级 Tab 区块（Overview、WeeklyPlan、BodyData 等）
│   │   ├── components/       # 业务组件（TodayHero、SettingsDialog、FeedbackDialog 等）
│   │   ├── components/ui/    # shadcn/ui 组件（按需保留，23 个）
│   │   ├── hooks/            # useAuth、useCountUp 等
│   │   ├── test/             # Vitest 单元测试（58 个测试文件 / 750 例）
│   │   └── types/            # TypeScript 类型定义
│   ├── e2e/                  # Playwright 用例（冒烟 / 离线 / 视觉）+ 本地 mock Supabase
│   ├── supabase/schema.sql   # 建表 + RLS 策略
│   ├── playwright.config.ts  # e2e 双 webServer 配置（dev 3100 + mock 54321）
│   └── README.md             # 开发详细文档
├── docs/                     # 技术方案、验收清单、推广截图与 e2e 视觉留档
├── review-2026-11-03/        # 一次完整走查报告（含截图，可删除）
├── .github/workflows/        # CI（check / e2e）+ CD（Pages 部署）+ Supabase 保活
└── DEPLOY.example.md         # 部署配置文档
```

## 🗒 更新日志

### 2026-11-06 → 11-10 · 最近迭代总览

一次完整走查之后连续合入的 8 个 PR 已全部落地，单测从 **231 → 339**。下面是速览，细节按轮次逐条展开（期间另有 [#49](https://github.com/Craftr-X/fitnessWeb/pull/49) 为方案文档，不计入功能迭代）。

| 方向 | 内容 | PR | 单测 |
|---|---|---|---|
| 反馈闭环 | 保存反馈后展示「下周会怎么变」并一键应用；云端读失败用本机缓存兜底，不再卡启动页 | [#48](https://github.com/Craftr-X/fitnessWeb/pull/48) | 231 → 246 |
| 计划可视化 | 今日页「本周 vs 上周」三行对比；「我的蜕变」入口按数据量收起 | [#50](https://github.com/Craftr-X/fitnessWeb/pull/50) | 246 → 254 |
| 数据可携带 | CSV 三张表（体重 / 训练记录 / 打卡），Excel 直开不乱码 | [#51](https://github.com/Craftr-X/fitnessWeb/pull/51) | 254 → 265 |
| 账号设置 | 菜单 5 → 3 项，导出 / 删除收进弹层；删除需输入邮箱确认，并补上 `flush()` 守卫 | [#52](https://github.com/Craftr-X/fitnessWeb/pull/52) | 265 → 274 |
| 反馈表单 | 可填写内容 + 联系方式，`mailto` / 复制双通道，二维码折叠 | [#53](https://github.com/Craftr-X/fitnessWeb/pull/53) | 274 → 287 |
| 工程验收 | Playwright 冒烟 4 条 + 本地 mock 后端 + CI 独立 `e2e` job + 12 张弹层截图 | [#54](https://github.com/Craftr-X/fitnessWeb/pull/54) | 287（不变） |
| 正确性 | 云端读失败期间改动落本机、刷新不丢、联网整份重推、8 秒写超时 | [#55](https://github.com/Craftr-X/fitnessWeb/pull/55) | 287 → 323 |
| 体验打磨 | 完成度去重、提醒折叠、可读性收敛、空态 / `poster` / 热区、12 张前后对比截图 | [#56](https://github.com/Craftr-X/fitnessWeb/pull/56) | 323 → 339 |

方案与验收清单：[T1–T7 总计划](docs/2026-11-06-next-tasks-plan.md) · [T7a 离线加固](docs/2026-11-09-t7a-offline-hardening-plan.md) · [T8 界面打磨](docs/2026-11-10-t8-ui-polish-plan.md)。

**已评估但明确不做**：Service Worker / PWA 应用壳离线、历史训练数据（当前 `setLogs` 只保留当前周）、T7b 按域分表 / 版本号 / 字段级冲突合并 —— 多设备并发仍是整文档 last-write-wins。

### 2026-11 · 一次完整走查后的重构

- **修复 6 个 P0**：训练日历塌陷成 131px / 月份英文（shadcn 组件用了 Tailwind v4 语法）、记组被预填的 0 阻断、蜕变弹窗超出视口、第 1 周「+0」文案、反馈完成度假默认值（导致 `<60%` 降阶规则永不触发）、「开始今日训练」不定位到今天
- **导航 5 → 3**：`今日 / 计划 / 数据`；每周反馈、营养建议降级为弹层，仍按需加载
- **英雄卡两态**：今日页完整版，计划/数据页压成一行 —— 移动端首屏占用 322px → 60px
- **计划页只展开今天**：日卡可折叠，移动端页高约 4300px → 1568px
- **Tab 路由化**：`#/today`、`#/plan`、`#/data`（HashRouter），刷新保持、返回键在 Tab 间回退
- **记组自动打卡**、**计时器振动**、**训练日历中文化 + 桌面两栏**
- **性能**：recharts 不再被首屏预加载、inspect 插件仅 dev 生效 —— 首屏 gzip **349KB → 237KB（−32%）**
- **清理**：删除 30 个没被引用的 shadcn 组件（−4199 行）与 20 个依赖；单测 225 → 231

### 2026-11-06 · 反馈闭环 + 首屏兜底

- **反馈闭环**：保存每周反馈后立刻显示「下周会怎么变」——例如「训练量下调：9 个动作各减 1 组」，
  可展开看到每个动作的 `3 组 → 2 组`，确认后一键应用；计划页顶部同样换成结构化摘要 + 明细
- **首屏兜底**：云端读取失败不再卡在「正在同步你的数据…」，也不会用默认值覆盖云端真实数据；
  失败时用本机缓存照常使用，顶部给「重试」
- **两处真实数据问题**：「已坚持周数」改用计划周数（此前会出现「第 16 周」配「已坚持 0 周」）；
  老用户没有训练目标时显示「目标：未设置」并提示补齐
- **文案**：第 2 周不再出现「动作次数 +0」，多段说明不再出现「。；」双标点
- 单测 231 → **246**（新增反馈闭环全链路、加载失败兜底等用例）

### 2026-11-09 · 今日页「本周 vs 上周」

- **三行对比**：「第 N 周进度」卡里那句「上周反馈：完成度 75%」升级为**完成度 / 训练天数 / 体重**三行对比，
  本周值实时计算、上周值并列展示；体重差值按目标着色（增肌涨为好、减脂降为好）。
  第 1 周显示「上周还没有可比数据」，而不是一排 `—`
- **「我的蜕变」入口按数据量收起**：不足 4 周或体重记录 <2 条时不显示入口（海报本就没有内容可讲），
  数据够了自动恢复显示；弹窗空态文案同步更新
- 单测 246 → **254**（新增 `weekCompare` 纯函数 5 例、蜕变入口收起 3 例）

### 2026-11-09 · CSV 导出（体重 / 训练记录 / 打卡）

- **三张表**：体重（含体脂 / BMI）、训练记录（按组展开重量与次数）、本周打卡（按整周计划展开，未勾也记「否」）；
  页头菜单「导出 CSV」→ 弹层三选一，文件名形如 `FitUp-体重-20261109.csv`
- **Excel 直开**：UTF-8 BOM + CRLF，中文表头不乱码；含逗号、引号、换行的字段自动转义，空数据只输出表头
- **数据边界**：`setLogs` 只保留当前周，导出的训练记录即现有数据，已在弹层内标注「仅包含当前周」
- 单测 254 → **265**（新增 `exportCsv` 11 例）

### 2026-11-09 · 账号设置弹层（T4）

- **页头菜单 5 → 3 项**：只留「意见反馈 / 设置 / 退出登录」；「导出我的数据」「导出 CSV」「删除账号」
  全部收进设置弹层，两个红色危险项不再并排出现
- **删除账号改为输入邮箱确认**：需原样输入登录邮箱（忽略首尾空格与大小写）才能点「确认删除」，
  替代原来的菜单直达 + AlertDialog 二次确认，避免三重确认；退出登录仍保留二次确认
- **修一个数据同步缺口**：删除前 `flush()` 返回 false 时（云端读取失败期间必然为 false）现在会中止并提示，
  此前忽略返回值继续删云端行，可能在数据未同步时把云端行删掉；删除顺序抽到 `account.ts` 并补了失败路径用例
- 单测 265 → **274**（新增 `SettingsDialog` 6 例、`deleteAccount` 3 例）

### 2026-11-09 · 意见反馈改成可填写的表单（T3）

- **表单成为主路径**：反馈内容（≤500 字）+ 可选联系方式（≤60 字）+ 字数计数，满 5 字才可发送；
  点击「发送反馈」打开系统邮件客户端（mailto，不经任何服务器），也可一键复制内容粘到微信 / 邮件
- **二维码降级为折叠区**：用原生 `<details>`，不新增依赖；手机端扫自己屏幕不成立的问题不再挡住反馈
- **兼容两种入口**：登录页「收不到验证码？点这里反馈」的非受控 `trigger` 模式、页头菜单的受控
  `open` 模式都保留；剪贴板不可用时降级为选中正文 + 提示，弹层 `max-h-[90dvh]` 可滚动
- 单测 274 → **287**（新增 `feedbackDialog` 10 例、`feedback` 纯函数 3 例）

### 2026-11-09 · Playwright 冒烟与视觉验收补齐（T6）

- **真实 Chromium 兜底**：新增 `app/e2e/mock-supabase.mjs`（54321，模拟 OTP / verify / `user_data`，
  无数据返回 `200 []`，含 `POST /__reset`）与 `app/playwright.config.ts`（mock 54321 + dev 3100 两个 webServer）。
  4 条端到端用例覆盖登录引导 / 记组打卡 / 反馈应用 / 路由刷新，`npm run test:e2e` 本地**连跑 3 次全绿**
- **CI 独立 `e2e` job**：仅 PR 触发、`needs: check`，不拖慢单测、不阻塞 Pages 部署
- **视觉验收补齐**：用同一套 Chromium 生成 T5 CSV / T4 设置 / T3 反馈三个弹层的
  390 / 1440 × 深浅色共 **12 张截图**，留档 `docs/e2e-screenshots/2026-11-09/`；`npm run test:visual` 可复现
- 单测数保持 **287**（e2e 用例不计入 Vitest）

### 2026-11-10 · 离线 / 弱网写入加固（T7a）

- **修掉「刷新即丢」**：云端读取失败（`loadError`）期间，打卡 / 记组 / 体重 / 反馈原本连本机缓存都不写，
  只存在 React 内存里，刷新就丢；现在改动始终落本机并置 dirty，但**仍禁止自动回写云端**（防旧缓存覆盖）
- **重试与联网**：有未同步改动时点「重试」或触发 `online` 事件改为「整份重推」，不再用远端旧数据冲掉离线写入；
  横幅如实显示待同步条数与「本机版本将覆盖云端版本」
- **不再卡死**：`saveUserData` 加 8 秒超时（迁移分支不会永久停在 splash），`getSession()` reject 时也会结束加载态
- **弱网可回归**：mock 后端新增 `POST /__fault`（offline / slow / error），3 条 `@offline` 端到端用例覆盖
  「断网记组 → 刷新仍在 → 联网重推」「删号后不重放复活」「慢网读超时不卡 splash」；CI 的 `e2e` job 一并跑
- 单测 287 → **323**（新增 36 例）；新增 4 张离线横幅截图留档 `docs/e2e-screenshots/2026-11-10/`
- **仍未解决**：整文档 last-write-wins，多设备并发时离线一方重推仍可能覆盖另一设备的写入；
  Service Worker / 应用壳离线缓存也不在本轮（见 `docs/2026-11-09-t7a-offline-hardening-plan.md` §5）

### 2026-11-10 · 页面整洁与体验打磨（T8）

- **数字去重**：「今日」Tab 原本同屏出现大号完成度 `%`、`已打卡 x/y`、进度条与对比行四处重复；
  现在完成度只由英雄卡进度环呈现，原卡片改名「本周 vs 上周」，只留三行对比与「填写本周反馈」入口
- **关键提醒折叠**：5 条长文案默认只显示最相关的 2 条，点「查看全部 5 条提醒」展开；
  状态只放 React 内存，**不新增 localStorage key**，删号 / 切账号的清理逻辑不变
- **可读性**：全站 28 处 `text-[10px]` / `text-[11px]`、`text-white/40…80`、`text-muted-foreground/60·/70`
  统一回到 `text-xs` / `text-white/90` / `text-muted-foreground`，深浅色小字不再发灰
- **空态与弱网**：体重 / 体脂 / BMI / 近 7 天变化的空值补说明文案；动作示范视频复用同组备用静态图
  作 `poster`，弱网下不再只有黑块加转圈；记组弹窗与历史记录删除按钮热区提到 44px
- **视觉验收**：`app/e2e/visual-ui-polish.spec.ts` 用同一份 spec 在改动前后各跑一次，
  390 / 1440 × 深浅色共 4 组前后对比 + 4 张展开态截图，留档 `docs/e2e-screenshots/2026-11-10-ui/`
- 单测 323 → **339**（新增 16 例）；`lint` 0 error、`build` 通过、`@smoke` 连跑 3 次全绿、
  `@offline` 3 条全绿、`@visual` 3 条全绿
- 方案与验收清单见 `docs/2026-11-10-t8-ui-polish-plan.md`；**本轮不含** SW / PWA、历史训练数据、
  数据层重构与 T7b

### 2026-11-14 · 趋势图按天聚合（T9）

- **图更干净**：体重趋势图从「一条记录一个点」改为「一天一个点」，同天早晚各称一次只取最后一次，
  X 轴标签只留 `M/d` 不再带时刻，多天趋势不再出现锯齿
- **明细不丢**：历史表格仍列全部记录（最近 15 条 + 总数），图表管趋势、表格管明细
- **实现**：新增纯函数 `app/src/lib/weightChart.ts`，图表取数与增删记录共用同一把「同一条记录」的尺子
- **视觉验收**：数据页 390 / 1440 × 深浅色 4 张截图留档 `docs/e2e-screenshots/2026-11-14-t9/`
- 单测 339 → **347**（新增 8 例）；`lint` 0 error、`build` 通过、`@smoke` 连跑 3 次全绿、
  `@visual` 4 条全绿
- 方案见 `docs/2026-11-14-t9-chart-day-aggregation-plan.md`；**本轮不含** 完整历史页（触发制）、
  SW / PWA 与数据层改动

### 2026-11-18 · 教学示范托管 Supabase Storage

- **自有桶**：`exercise-demos/videos/{key}.mp4` 公开读；`VITE_SUPABASE_URL` 有值时 `mw()` 走 Storage，否则仍回退 MuscleWiki
- **缺口清单**：`docs/demo-video-gaps.md` 由 `classifyDemoGaps` 生成；日常 `npm test` 只防内容与清单漂移，`npm run gaps:demo` 才重写文档
- **本地镜像**：`npm run mirror:demos` 下载 MW、可选 ffmpeg 压缩后用 service role 上传（需 `apikey` + `Authorization`）
- 单测 347 → **358**（新增 `demoUrls` / `demoGaps` / `writeDemoGapsDoc` 等 11 例，30 个测试文件）

### 2026-11-19 · 记组弹窗迷你趋势 + PR 标记（T10）

- **迷你趋势**：记组弹窗内对负重动作展示最近 5 次最大重量 SVG 折线（不开新页）
- **PR 标记**：末点达历史最大显示 PR；保存创新高时 toast「新纪录」
- 单测 358 → **370**（新增 `setLogTrend` 与弹窗趋势/PR 断言等 12 例，31 个测试文件）；
  `lint` 0 error、`build` 通过、`@smoke` 连跑 3 次全绿
- 方案见 `docs/2026-11-19-t10-setlog-mini-trend-plan.md`；**本轮不含** 完整历史页（触发制）、
  自重/时间类次数趋势、SW / PWA

### 2026-11-21 · 反馈自动完成度 / 计划预览 / 训练顺延

- **反馈**：完成度按打卡自动算（休息日不计），草稿提升到 Home，关弹层不丢
- **引导**：新用户可「先看计划」再正式开始；有专项运动时力量日上限 5
- **顺延**：今日训练可换到下一休息日并清理错位打卡
- 合入 [#65](https://github.com/Craftr-X/fitnessWeb/pull/65)；单测口径至 **377**

### 2026-11-21 · 首周体验三连

- **休息日导向**：主 CTA「去练周X」，并滚到下次力量/运动日卡
- **弱化周切换**：完成度 &lt; 50% 时收起「沿用 / 完成本周」大按钮
- **计划默认折叠**：只展开今天（休息日再展开下次训练），桌面也不再默认全开
- 合入 [#67](https://github.com/Craftr-X/fitnessWeb/pull/67)；单测 377 → **381**；
  方案见 `docs/superpowers/plans/2026-11-21-ux-first-session.md`

### 2026-11-28 · 登录文案区分新老用户

- **登录页迎宾语义**：邮箱步骤标题按本机登录痕迹区分——全新用户显示「欢迎来到 FitUp」+「新邮箱将自动创建账号，无需注册」安抚副标题，回头客维持「欢迎回来」（新增 `authHistory.ts` 只读判定：`sb-` 前缀 session 存储或旧版迁移 key，隐私模式异常退化为新用户文案，不写入任何新 key）
- **视觉留档**：新增 `visual-auth-copy.spec.ts`，新用户/回头客两态 × 390/1440 截图存 `docs/e2e-screenshots/2026-11-28-login-copy/`
- 单测 407 → **425**（36 个测试文件），Playwright 视觉用例 4 → 6 条

### 2026-11-28 · 核心 bug 与边界校验批量修复（T1–T9）

- **跨周数据与日期修复**：解除 `setLogs` 跨周保存截断（最多保留 30 次跨周记录）；修复周日生成下周计划 `startDate` 落点避免周一连跳两周
- **同步与账号隔离**：对齐冷启动远端加载后的 `syncedStateRef` 基线（消除无改动冗余回写）；`<Home key={user.id}>` 隔离切号内存状态，正常退出时清理本机缓存
- **周期与交互修正**：引入 `cycleId` 隔离重新定制后的旧周期反馈；`planDiff` 过滤手动换动作/顺延差异；顺延保护周日复盘日并同步扣减当日活跃度；收拢 `useAuth` 为顶层单实例
- **边界兜底**：邮箱 `.trim()`、首次记重不误报 PR、体重/体脂输入范围校验与近 7 天按目标着色、饮水提示随运动联动、`deleteCloudRow` 8 秒超时、远端结构兜底
- **登录防刷（Turnstile）**：可选接入 Cloudflare Turnstile（`VITE_TURNSTILE_SITE_KEY`），发信与重发自动消耗并重置一次性 token，60s 冷却持久化到 `sessionStorage`
- **教学视频全覆盖与防误降级**：为热身/拉伸 14 项与俄罗斯转体侧面补齐 MuscleWiki 真实 `.mp4`（73 个动作 100% 双视角视频）；`mw()` 支持 Storage 未同步时回退 MuscleWiki 原链，视频超时放宽至 8s（`preload="auto"`），`mirror-demos.mjs` 补充 `-movflags +faststart`
- 单测 381 → **407**（34 个测试文件）

### 2026-12-11 · Keep-alive 加固：每 6 小时真实写入心跳表

- **保活升级**：GitHub Actions 保活任务从每天 1 次匿名只读请求改为每 6 小时（UTC 00/06/12/18）往专用心跳表 `keepalive_ping` 真实 upsert 1 行——给 Supabase 免费版「过去一周数据库活动」口径制造真实写入（单行表、无用户数据，anon key + 窄 RLS 策略；提高概率不是保证，预警邮件仍是真正的预警信号）
- **探针重写**：新增零依赖 `app/scripts/keepalive.mjs`，三步探针 = 写心跳 + 读回校验（主判据）→ 查业务表 → `/auth/v1/health` 诊断；配置缺失 / 401 / 403 / 404 / 读回不过均有可操作的分类报错，不再静默红
- **首次手动步骤**：老项目需先在 SQL Editor 执行 `app/supabase/schema.sql` 末尾的心跳表段（整段可重复执行）
- 单测 425 → **437**（新增 `keepalive` 探针 12 例，37 个测试文件）
- 方案见 `docs/2026-12-11-keepalive-heartbeat-plan.md`

### 2026-12-12 · AI 产品审查批次 1（P0 数据安全与稳定性热修）

- **离线与同步防呆**：读失败（`loadError`）期间禁止 `Home` 自动跨周标脏；`dirty=1` 但本地缓存缺失/损坏时清除 `dirty` 并拉取远端防空覆写；`retry()` 并发新改不死锁；`sync`/`account` 超时通过 `AbortSignal` 中止底层请求；监听多标签页 `storage` 同步并防止删号后挂起防抖复活数据
- **数据清洗与日期安全**：`readCache`、`readLegacyData` 与 `loadUserData` 统一过结构清洗，旧版 `fitup:*` 迁移上云后自动清理防跨号串数据；新增 `parseLocalDate`/`formatLocalDate` 修复 6 处非法日期崩溃与 `Home` `todayPlan` 越界兜底
- **导出、人机与引导防错**：CSV 导出防护公式注入（CWE-1236）并排序体重表；`TurnstileWidget` 移除失效脚本防重试死锁；`ErrorBoundary` 自动刷新增加 15s TTL 防环；`Onboarding`「先看计划」前置基础信息校验与 `NaN` 拦截；`docs/2026-10-18-account-data-rights.md` 清理 SQL 增加 7 天宽限
- 单测 407 → **421**（35 个测试文件）

### 2026-12-12 · AI 产品审查批次 2（P1 核心路径与计算口径修复）

- **口径与语气统一**：`weekCompare` 复用 `calcWeekProgress` 排除 `rest` 休息日，勾选休息日放松项不再累加训练日历 `activity`；`computeTransformation` 在有记录时取 `Math.max(weekPlan.week, feedbacks.length)`；抽离共享 `weightToneClass` 并复用 `weightDeltaTone` 统一多页面体重变化着色
- **计划与动作替换修复**：`SORENESS_GROUP` 补齐 3 天推拉腿与 2 天全身分化映射；`listAlternatives` 新增 `SPARE_POOL` 与 `excludeNames` 确保"换一个动作"零重叠且全命中示范库；`WeeklyPlan` 支持折叠首页聚焦日卡、分离 `confirmSource` 确认状态、按 `week - 1` 反馈计算换动作组数、`ExerciseLogDialog` 加 key 重置、`rescheduleToday` 后展开目标日；`copyWeekPlanFromProfile` 按 `plan.startDate + 7d` 顺延日期
- **新用户引导与周末体验**：`Onboarding`「先看计划」预览页主按钮设为「继续完善偏好」并明示默认画像假设、多天提示完整训练日数；`TodayHero` 周末跨周休息日文案软着陆，第 1 周零打卡周日新用户暂不弹出紧迫催交反馈横幅
- 单测 421 → **433**（36 个测试文件）

### 2026-12-12 · AI 产品审查批次 3（P1 UI/UX 与多端视觉修复）

- **Tailwind v3.4 类名与细节修复**：替换全站 `aria-invalid:` / `outline-hidden` / `has-focus:` / `h-4.5` / `gap-[--spacing(...)]` / `bg-emerald-400/8` 为 Tailwind v3.4 合法语法；`Auth` 验证码 6 格补全左边框，器械隐身单选补充 `has-[:focus-visible]` 轮廓；`BodyData` 日历同日称重与反馈双圆点拆分为 `::before` 与 `::after` 互不覆盖
- **移动端防溢出与平板对齐**：`Nutrition` 表格改 `table-fixed` + `whitespace-normal` 消除 `390px` 横向溢出，`Home` 营养与反馈弹层补充标准 `DialogHeader` 避让关闭按钮；`BodyData` `390px` 历史记录切换紧凑卡片行且输入表单改响应式栅格；`WeeklyPlan` 网格补充 `items-start` 消除 `768/1440px` 折叠卡片拉伸留白、记组末列扩至 `2.75rem`；`Feedback` 弹层改单栏排布；`Overview` 指标卡防折行断词
- **对比度、悬浮计时器与热区提升**：加深 `--primary`（`173 82% 26%`）、`--destructive`、`TodayHero`（`teal-800`）、周日/进阶横幅与深浅色危险文本对比度达 WCAG AA；`RestTimer` 降层至 `z-40` 并适配 `safe-area-inset-bottom`、`<main>` 底部增加 `pb-24`；高频图标热区扩至 `40–44px`；`SettingsDialog` 邮箱改为只读展示文本块消除打开全选；同步刷新 `docs/e2e-screenshots/` `test:visual` 留档
- 单测 433 → **444**（37 个测试文件）

### 2026-12-12 · AI 产品审查批次 4（P1 分包性能与 QA 门禁补全）

- **分包与首屏优化**：`vite.config.ts` 改为函数式 `manualChunks` 完整拆分 `react`（含 `react-dom`/`scheduler`/`react-router`、`230.23 kB`）与 `supabase`（`211.93 kB`），主包 `index` 从 `521.10 kB` 降至 **`77.17 kB`（gzip `24.90 kB`）** 且 `dist/index.html` 无 `recharts` 预加载；`App.tsx`（`Home` / `Auth`）、`Home.tsx` / `Overview.tsx`（`Onboarding` / `TransformationDialog`）与 `celebrate.ts`（`canvas-confetti`）均改为懒加载 / 动态导入
- **Mock 与 CI 门禁加固**：`mock-supabase.mjs` 补齐 `DELETE` 故障注入、`/storage/v1/` 路由与 Auth/RLS 故障开关；`offline-write.spec.ts` 增加 `afterEach` 故障复位与 `cache !== null` 防假阳断言；`.github/workflows/ci.yml` 补齐 `test:types`、`main` push E2E 阻塞部署、`@smoke × 3` 循环及失败 artifact 上传
- **核心测试覆盖扩张**：新增 `tsconfig.test.json`；新增 `onboarding.test.tsx`、`auth.test.tsx`、`errorBoundary.test.tsx`、`transformationDialog.test.tsx`、`syncLoad.test.ts`、`home.test.tsx`；新增 Playwright `core-flows.spec.ts` 覆盖 768px 平板、动作替换零重叠、负重记组、体重增删、老用户重定制、退出登录与 503 重试
- 单测 444 → **461**（43 个测试文件）

### 2026-12-12 · AI 产品审查批次 5（P2 体验精修、无障碍与基础设施加固）

- **表单与文案打磨**：`Overview` 身高输入改为失焦/回车提交（`100–250 cm`）防输入中途抖动重算；`BodyData` 支持表单回车提交、保存 toast 与按目标区分的体重趋势文案；`Nutrition` 接入 `fallbackWeightKg` 并在睡眠/恢复卡片采用目标中性文案；`ExerciseLogDialog` 聚焦自动全选 `'0'` 且有未保存修改时防误触关闭丢数
- **无障碍、示范与布局稳定**：`index.css` 为 `.animate-pulse` 与弹窗补齐 `prefers-reduced-motion` 降级；`WeeklyPlan` 滚动遵守减弱动画设置；`Auth`/`Feedback` 补全 `role="alert"`/`status` 与 `htmlFor`/`id`；`ExerciseDemoButton` 角标移至左上角并新增双帧暂停开关与失败「点击重试」；`Home` 将 `<TabsList>` 移至 `TodayHero` 上方消除切 Tab 跳动
- **状态健壮性、草稿与渲染性能**：`Auth` 冷却按邮箱绑定并 `try/finally` 防按钮卡死，`useAuth` 增 unmount 守卫与错误中文化，`useCountUp` 保护 `duration <= 0`，`account.deleteAccount` `signOut` 异常兜底，`Home` 重定制提示明确保留历史数据；`FeedbackDraft` 按 `(week, cycleId)` 隔离且限制 `maxLength={500}`、`WeeklyPlan` 清理过期周 `checks` 并移除未勾键；`useCloudStorage` 跳过无变化写入并稳定 setter，`AnimatedNumber`/`AnimatedProgressRing` 隔离逐帧渲染，`BodyData` 日历改 `Set` 查找，移除 `store.test.ts` 重复用例块，图表 E2E 改 SVG 路径稳定性等待
- **Supabase 与脚手架加固**：`schema.sql` 增加 `jsonb_typeof`/512KB 上限、`updated_at` 触发器与幂等策略；`storage-exercise-demos.sql` 限定 `authenticated` 与 5MB/`video/mp4`；`mirror-demos.mjs` 增加 key 白名单、30s 超时、`.tmp` 原子落盘与 `Cache-Control`；`keepalive.yml` 与 `keepalive.mjs` 对接心跳表保活
- 单测 461 → **464**（44 个测试文件，已去重 5 例并新增 8 例回归）；合入 `origin/main`（PR #69 / #70 共 +30 例）后全量 **494** 例（47 个测试文件），Playwright 视觉用例同步为 **6** 条

### 2026-12-13 · 修复动作示范图文不符与近似替代警示

- **精准匹配真实片源**：将 `demos.ts` 中 `哑铃三头臂屈伸`、`哑铃颈后臂屈伸` 从错误的「绳索下压（近似）」替换为 MuscleWiki 真实存在的 `male-Dumbbells-dumbbell-overhead-tricep-extension-front` / `-side`；将 `窄距俯卧撑` 替换为 `male-Bodyweight-diamond-push-ups-front` / `-side`，移除多余近似标签
- **近似替代醒目提示**：`ExerciseDemoButton` 识别到 `（近似）` 标签时在媒体上方展示高对比琥珀色提示条，明确提醒「当前视频为同肌群近似替代动作，具体器械与动作轨迹请以下方文字步骤为准」
- 单测 494 → **496**（47 个测试文件，+2 例动作对齐与近似提示条回归测试）

### 2026-12-22 · 训练页逐组记录

- **独立训练页 `#/train/:dayIdx`**：新增 `app/src/sections/TrainSession.tsx`（由 `Home` 懒加载）与纯函数模块 `app/src/lib/workout.ts`，从今日页「开始今日训练」或计划页紧凑卡「去训练」两步内直达当前训练日；非 `0–6` 索引、休息日或空动作日自动回到 `#/today`，保持登录态与错误/待同步横幅，并隐藏顶部与底部 Tabs。
- **逐组自动保存与休息计时**：支持负重 / 自重 / 计时三种负荷校验、按今天上一组 → 上次训练同序号 → 空的预填顺序、首练逐组加重不误报新纪录、加组 / 修改 / 二次确认删除 / 跳过 / 提前结束、热身拉伸单击打卡及「这个动作的记录」本周统计；`RestTimer` 新增 `raised` 避让底部主按钮与 `stop()` 句柄，进入训练小结（含全部完成、提前结束与「查看小结」）自动停止并隐藏计时器。
- **训练小结与多端留档**：展示完成动作数、总组数、总容量、新纪录与本次动作和上次训练对比，全部完成触发一次庆祝动画并支持「返回修改」；补充 `train-session` Playwright 冒烟 2 条、离线 1 条及 390 / 1440 × 深浅色 8 张视觉截图（留档 `docs/e2e-screenshots/2026-12-22-train-session/`），不改动数据层、依赖与 `localStorage` key，计划页原记组入口保留至后续任务处理。
- 单测 496 → **576**（49 个测试文件，PR [#77](https://github.com/Craftr-X/fitnessWeb/pull/77)；Playwright 冒烟 8 条、离线 5 条、视觉 7 条）

### 2026-12-23 · 今日页重排

- **今日课卡 6 态（`TodayHero` + `lib/workout.ts`）**：新增 `findNextIncompleteDay`、`classifyTodayCard`、`getFeedbackEntryState` 纯函数判定 `future`（`weekPlan.startDate > today` 显示「第 N 周从 M月d日 开始」并隐藏全部反馈入口）、`done`（完成摘要 + 次按钮「查看记录」，无主按钮）、`in_progress`（「继续训练 x/y」）、`ready`（「开始训练」）、`first_week_rest`（第 1 周零打卡直接「现在就练第一课」）与 `rest`（恢复建议 + 下一节未完成课 + 文字按钮「提前练」）。
- **精简今日页（`Overview` 7/12 + 5/12）**：左栏放今日课卡与 7 天状态条（点击跳计划页并展开对应日），右栏保留反馈入口（周日按是否有课与填报态区分主/次按钮，工作日低调入口）、老用户无目标补填提示、一行最近体重（「记一笔」跳数据页聚焦 `#bd-weight`）、一行蛋白质目标（点击打开营养弹层）与「我的蜕变」入口；移除渐变英雄卡、进度环、身体数据卡、今日任务卡与 5 条提醒卡，体重数值在今日页只出现一次。
- **能力迁移与跨页提示**：身高编辑（`100–250` 校验、Enter / Esc / 失焦行为）迁入 `SettingsDialog`；「重新定制计划」入口与弹窗迁入 `Home` 页头菜单；抽出 `WeekCompareCard` 放到 `BodyData` 顶部（不带反馈按钮）；移除计划 / 数据页紧凑英雄卡，仅在今天训练进行中时显示一行「训练进行中 x/y · 继续」。
- **视觉与门禁**：`visual-today-focus.spec.ts` 生成 5 态 × 390/1440 × 深浅色共 20 张截图留档 `docs/e2e-screenshots/2026-12-22-today/` 并校验 390×844 首屏完整与无横向溢出；方案见 `docs/2026-12-22-today-focus-plan.md`。
- 单测 576 → **616**（50 个测试文件，Playwright 冒烟 8 条、离线 5 条、视觉 8 条）

### 2026-12-24 · 计划页改为看和调（任务 3）

- **计划页信息架构重排（`WeeklyPlan.tsx`）**：顶部一行展示周次、起止日期与完成度，下方单行调整说明可展开全文与 `planDiff` 明细，移除蓝紫渐变横幅与橙色周日横幅；390 单开手风琴默认全部折叠、首屏看全周一到周日（带 `focusToken` 进入自动展开并滚动定位），1440 左 `5/12` 列表 + 右 `7/12` 选中日详情。
- **训练统一收口进训练页**：移除 `ExerciseLogDialog`、行内记组按钮与休息计时按钮，日详情保留补打卡勾选、换动作、顺延今日训练、只读「本次 / 上次」摘要与「进入训练」主按钮；同步补齐训练页 5 项测试缺口（迷你趋势 / PR 徽标 / 跨周保存 / 编辑取消 / 删到 0 组保留历史）并迁移计划页相关单测与 E2E。
- **「下周计划」区按钮收敛**：合并旧橙 / 蓝两横幅；周日态移到列表上方并提供「去填反馈」，未达 50% 时明确写明「本周剩余的课会被替换」。
- **视觉留档**：新增 `visual-plan-overview.spec.ts`，12 张截图存 `docs/e2e-screenshots/2026-12-23-plan/`，并同步更新 4 张离线横幅截图。
- 单测 616 → **606**（50 个测试文件，旧记组弹窗相关用例随实现迁移改写，净 −10）；Playwright 视觉 8 → **10** 条；PR [#79](https://github.com/Craftr-X/fitnessWeb/pull/79)

### 2026-12-24 · 按实际记录建议重量（任务 5）

- **建议规则（`lib/loadSuggestion.ts`）**：`shouldHoldProgression` 按**同 `cycleId`** 上周反馈判定暂缓加重（难度 ≥ 4 / 完成度 < 60 / 睡眠 < 6h 任一命中，第 1 周不适用）；`suggestLoad` 仅处理负重动作，次数区间解析失败或无有效历史返回 null，规则命中即停：**间隔 ≥ 14 天保持找回状态 > 连续两次同重量低于下限减一档 > 上次全部目标组达上限加一档（暂缓时保持）> 默认保持「先把每组做到 X 次再加重」**；档位 ≥ 20 kg 用 2.5 kg、否则 1 kg，下限 1 kg 且减档不高于上次重量。
- **预填优先级**：今天上一组 > 建议重量（加重预填次数下限，保持 / 减重预填上次同序号次数）> 上次记录 > 空；建议只是预填，保存永远按用户实际输入落库。
- **训练页展示**：动作目标行下以普通文字显示「建议 X kg · 原因」，加 / 减档时附「没有这个重量就用最近的一档」；无历史负重动作的选重提示改为普通文字并去除重复；自重 / 计时动作不显示建议。
- **视觉留档**：新增 `visual-load-suggestion.spec.ts`（mock 后端种历史数据直达训练页），有建议 / 无历史 × 390/1440 × 深浅色 8 张截图存 `docs/e2e-screenshots/2026-12-24-load-suggestion/`。
- 单测 606 → **655**（51 个测试文件，+49：`loadSuggestion` 纯函数 44 例 + 训练页组件 5 例）；Playwright 视觉 10 → **12** 条；PR [#80](https://github.com/Craftr-X/fitnessWeb/pull/80)

### 2026-12-25 · 允许调整本周的课（任务 4）

- **本周计划可编辑（`lib/planEdit.ts`）**：新增纯函数 `addExercise`（插到最后一个拉伸之前，同步顺移当天 `checks`，同天重名拒绝）、`removeExercise`（只能删可记组动作、至少保留 1 个、已打卡拒绝，`checks` 前移）、`changeSetCount`（只改「N 组」，钳制 1–6，次数区间 / 秒数不变）、`moveTrainingDay`（与目标日交换并修正周几，不写 `skippedDays` 并清除两个位置的残留顺延标记；来源日或目标训练日有打卡时拒绝；目标休息日的打卡清除；挪到周日复盘日时原位置变为普通休息日）；`replaceExercise` 抽出为计划页与训练页共用；`planEngine.ts` 仅导出 `buildRestDay`。
- **计划页「调整这天」**：力量日进入调整模式后主按钮变为「完成调整」，可记组动作显示 − / 组数 / +、「换」与红色文字「删」（二次确认），底部固定写明「只改本周；沿用本周计划时会一起带走」并提供「加动作」（胸 / 背 / 肩 / 手臂 / 腿 / 核心 切换，候选带动作示范）与「挪到…」；专项运动日只提供「挪到…」；新增共享弹层 `ReplaceExerciseDialog` / `AddExerciseDialog` / `MoveDayDialog`。
- **训练中换动作**：训练页记组步骤新增「换动作」并复用同一弹层；替换后旧动作已记录的组保留在旧动作名下并提示，新动作按自身历史预填。
- **反馈调整不再误报**：`lib/planDiff.ts` 新增 `diffFeedbackAdjustment`，用同一画像 / 周次 / 上周反馈重建引擎计划，只保留与引擎结果一致的变化，手动改的组数不再显示为「上周反馈的调整」。
- **视觉留档**：新增 `plan-edit.spec.ts`（`@smoke`：周一加动作并改组数，刷新后仍在）与 `visual-plan-edit.spec.ts`（`@visual`：调整模式、加动作弹层两态 × 390 / 1440 × 深浅色 8 张，存 `docs/e2e-screenshots/2026-12-24-plan-edit/`，并校验 390 / 768 / 1440 无横向滚动与触控高度 ≥ 44px）。不改动数据层、依赖与 `localStorage` key。
- 单测 655 → **689**（53 个测试文件，+34：`planEdit` 纯函数 26 例 + 计划页调整模式 7 例 + 训练页换动作 1 例）；Playwright 冒烟 8 → **9** 条，视觉 12 → **13** 条；PR [#81](https://github.com/Craftr-X/fitnessWeb/pull/81)

### 2026-12-26 · 数据页看得到训练结果（任务 6）

- **训练历史聚合（`lib/trainingHistory.ts`）**：新增纯函数 `isTimedExercise`（汇总 `POOL` / `SPARE_POOL` / `INJURY_SUBSTITUTES` 的 `timed` 标记，未知动作按次）、`dayTrainingDetail`（聚合单日动作组记录与打卡数，动作按名称排序）、`strengthChanges`（取至少有 2 次有效重量记录的动作从现存最早到最近一次最大重量变化，按最近日期倒序/同日名称升序最多 5 项，修正浮点误差）、`defaultSelectedTrainingDate` 与 `formatWorkoutSet`。
- **力量变化卡与日历单日明细（`BodyData.tsx` + `Home.tsx`）**：`Home` 向 `BodyData` 传入 `setLogs`（`Props` 保持可选兼容）；新增「力量变化」卡片（注明「按每个动作最近 30 次记录」，上升绿色、持平/下降普通色，空态「同一动作记满 2 次后显示」）；`TrainingCalendarCard` 改为单日选择（默认最近训练日，否则今天；翻月不改选中日；深浅色区分训练日/今天/选中），下方展示当天动作组明细（`24kg×10` / `12 次` / `45 秒`）、仅打卡「完成 N 项，没有记录组数」或空白日「这天没有训练记录」。
- **两栏响应式布局**：`BodyData` 改用 `lg:grid-cols-12`（1440 左训练：本周对比 → 力量变化 → 训练日历明细，右身体：体重录入 → 趋势，体重历史横跨底部；390 按同一顺序竖排），不改动体重录入校验、趋势图与 `#bd-weight` 聚焦逻辑，不动数据层、依赖与 `localStorage` key。
- **视觉留档**：新增 `visual-data-training-results.spec.ts`（`@visual`：有数据 / 空数据两态 × `390 / 1440` × 深浅色共 8 张截图，存 `docs/e2e-screenshots/2026-12-22-data/`，并校验 `390 / 768 / 1440` 无横向滚动与日历触控尺寸）。
- 单测 689 → **715**（55 个测试文件，+26：`trainingHistory` 纯函数 16 例 + `BodyData` 训练结果组件 10 例）；Playwright 视觉 13 → **15** 条；PR [#82](https://github.com/Craftr-X/fitnessWeb/pull/82)

### 2026-12-26 · 固定每周训练日（任务 7）

- **数据与计划引擎（`types/index.ts` + `planEngine.ts`）**：在 `Profile` 新增可选字段 `trainWeekdays?: number[]`（`0=周一` .. `6=周日`），不做数据迁移；新增 `resolveTrainWeekdays` 过滤/去重/排序并在有专项运动时自动剔除周六、超限或不足 2 天时安全回退 `trainDaysPerWeek`；扩展 `assembleWeek` 与 `buildWeekPlanFromProfile`，选周日时周日排力量课不被复盘休息日覆盖，自动跨周、生成下周与反馈预览均按固定日期排课，`copyWeekPlanFromProfile` 保持沿用本周日期。
- **共用星期选择器与联动（`lib/trainWeekdays.ts` + `TrainWeekdaysPicker.tsx` + `Onboarding.tsx` + `WeeklyPlan.tsx` + `Home.tsx`）**：引导页用周一–周日多选替换天数滑块（「先看计划」保持默认一三五，切到有专项运动时自动取消周六并提示）；计划页「下周计划」区新增「固定训练日」次按钮与弹层，保存仅更新 `profile` 两个字段且提示「从 M月d日 那周开始生效，本周不变」（天数变化时补充「每天练的部位也会重新分配」），周中改期不触发 `diffFeedbackAdjustment` 误报，周日有课时 `calcWeekProgress` 与 `getFeedbackEntryState` 正常联动。
- **E2E 与视觉留档**：新增 `train-weekdays.spec.ts`（`@smoke`：引导选二四六 → 刷新改一三五本周不变 → 应用下周日期已变）、`offline-write.spec.ts` 断网改固定训练日回归用例及 `visual-train-weekdays.spec.ts`（`@visual`：引导选择 / 运动禁用周六 / 计划页弹层三态 × 390/1440 × 深浅色 12 张截图存 `docs/e2e-screenshots/2026-12-22-train-weekdays/`，校验 390 一行 7 按钮且高度 ≥ 44px）。
- 单测 715 → **743**（58 个测试文件，+28 例）；Playwright 冒烟 9 → **10** 条、离线 5 → **6** 条、视觉 15 → **16** 条；PR [#83](https://github.com/Craftr-X/fitnessWeb/pull/83)

### 2026-12-28 · 修复 `@visual` 用例星期依赖

- 在 `app/e2e/helpers.ts` 新增共享 `mockBrowserDate`，`visual-plan-overview.spec.ts` 与 `visual-today-focus.spec.ts` 固定浏览器时间到周一训练日（`2026-12-21T10:00:00`），消除周六/周日因默认休息日排期导致的 1440 主按钮缺失与状态漂移，并修复 `visual-today-focus.spec.ts` 第 4 态前云端打卡防抖落盘竞态；单测与用例数量不变，PR [#84](https://github.com/Craftr-X/fitnessWeb/pull/84)

### 2026-12-28 · 反馈入口主推「复制 + 微信群」并降级 `mailto`

- **主路径调整（`FeedbackDialog.tsx`）**：实心主按钮改为「复制反馈内容」（沿用 ≥ 5 字禁用校验与剪贴板降级自动选中正文），移除 `<details>` 折叠壳默认展示「FitUp 健身搭子群（内测）」二维码，将 `mailto:` 降级为底部次级文字按钮（`1443608354@qq.com`），并同步更新 390 / 1440 深浅色 `t3-feedback` 视觉留档。
- 单测 743 → **746**（58 个测试文件，+3 例；含 7 项单点变异验证与独立双轴审阅 P2 清零）；PR [#85](https://github.com/Craftr-X/fitnessWeb/pull/85)

### 2026-12-28 · 示范视频与动作语义对齐修复

- **动作与示范对齐（`demos.ts`）**：修复 `上斜俯卧撑`、`哑铃罗马尼亚硬拉`、`臀桥`、`绳索卷腹` 4 处错配为实测 200 OK 原片；`超人式` 转正原片、`绳索飞鸟` 改用蝴蝶机夹胸视频与 `Butterfly` 备用图并标近似；`负重卷腹` 补齐近似警示；`杠铃/哑铃肩上推举` 与 `肩上推举` 拆为杠铃+哑铃双视角；`热身：开合跳` 与 `动态热身` 对齐肩部环绕与 `Star_Jump` 备用图。全量 **226** 条唯一外链（101 `.mp4` + 125 `.jpg`）实测 100% 2xx。
- 单测 746 → **750**（58 个测试文件，+4 例；含独立双轴审阅 P2 清零）；PR [#86](https://github.com/Craftr-X/fitnessWeb/pull/86)

## 🤝 参与贡献

欢迎提交 Issue 和 Pull Request！

1. Fork 本仓库
2. 创建特性分支：`git checkout -b feat/amazing-feature`
3. 提交改动：`git commit -m "feat: add amazing feature"`
4. 推送分支：`git push origin feat/amazing-feature`
5. 发起 Pull Request

提交前请确保 `npm run lint` 和 `npm run test` 全部通过。

## 📄 License

基于 [Apache License 2.0](LICENSE) 开源。

---

<div align="center">
  如果这个项目对你有帮助，欢迎 ⭐ Star 支持一下！
</div>
