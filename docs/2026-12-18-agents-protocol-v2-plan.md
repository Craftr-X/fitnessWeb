# 方案：协作协议 v2——AGENTS.md 自包含化与流程分级

> 日期：2026-12-18 · 分支：`docs/agents-protocol-v2` · 来源：对应用架构、`AGENTS.md`、Skills 与工作流的一次全面复审（基线 `origin/main@fdd35cf`） · **PR：#74（待用户确认 §5 规则变化后合并）**

## 1. 目标

把 `AGENTS.md` 从「指向一堆已不存在或名实不符的外部技能」改成**自包含**的流程权威，并把五角色流水线按任务规模分级，让常规任务的固定开销降下来，同时不降低合并质量。

一句话结论：**应用架构不需要重构；需要重构的是流程层。**

## 2. 现状与证据（已实证）

### 2.1 应用架构：健康，规模相称，本轮不动

- 单文档 React 19 + Vite 7 + TS strict SPA，领域逻辑是 `app/src/lib/` 下的纯函数（`planEngine` / `weekCompare` / `setLogTrend` / `planDiff` 等），每个都有对位单测；47 个测试文件 / 496 例，13 个 Playwright spec。
- PR #71（2026-12-12）已做过一轮多角色审查并落地 P0–P2：修了分包、路由懒加载、离线防丢、缓存清洗、公式注入，补了 `tsconfig.test.json` 与 `test:types`。剩余的 P3 项在 `docs/ai-review/07-improvement-roadmap.md` 第五节。
- 仍然存在的结构债，都有明确归属，不单独开工：
  - `store.ts` 把「记组纯函数 + 本地缓存 key + 同步引擎」混在一个文件里，并与 `sync.ts` 互相 import；
  - 完成度、体重方向等口径多处重复（`docs/ai-review/03-frontend-arch-review.md` FE-C3）；
  - 整文档 last-write-wins（T7b，已裁定触发制）。

### 2.2 流程层：问题清单

| # | 问题 | 证据 |
|---|---|---|
| 1 | `dev-loop` 技能不存在，`AGENTS.md` 首段与「教训写回 retro-log」悬空 | 它是 Hermes Agent 上的多角色闭环（pm / product / dev / qa / reviewer 五个 profile + Kanban 看板），本机所有技能目录均无此技能；自优化协议因此从未执行过 |
| 2 | `code-review` 名实不符 | 该插件实为 Claude Code 的斜杠命令：面向 `CLAUDE.md`（本仓库是 `AGENTS.md`）、指定 Haiku / Sonnet 代理、置信度 ≥80 才报、并用 `gh pr comment` 公开评论 PR。它不是技能，Skill 工具调不到，也不是「Standards + Spec 双轴、P0–P3」 |
| 3 | 硬门禁与 CI 脱节 | CI 已有 `test:types`，e2e 已改为 PR 与 main 都跑（`@smoke` ×3 + `@offline`）并阻断部署；`AGENTS.md` 的门禁清单没有 `test:types`，还要求本地手跑 `@smoke` ×3 |
| 4 | 重簿记跨工具、跨机器不可持续 | 决策记录停在 2026-12-11，PR #71–#73（30 个提交 / 175 个文件）零记录；`TODO.md` 写「远程只剩 main」，实际还有 3 个已合并分支 |
| 5 | 五角色流水线对 1.3 万行的单人项目过重 | 「测试代理必须与研发不同代理」要防的「谎报测试结果」已由 PR 上必跑的 CI 确定性兜住；真正带来增量信息的只有独立上下文的审阅和 CI |
| 6 | 簿记开销偏高 | 本地 `main` 的 204 个提交里 `docs:` 50 / `feat:` 47；远端新增 30 个提交里 `docs:` 10 个，其中 4 个只为同步单测数（433 → 444 → 461 → 496） |
| 7 | 方案与流程格式有五种并存 | `docs/*-plan.md`、`docs/superpowers/plans|specs/`、`.superpowers/sdd/`（SDD 台账，T10 实际用的，且记录过一次审阅包与 brief 错位）、`docs/ai-review/00-review-plan.md`、`.zcode/plans/` |
| 8 | 常设边界不在仓库里 | 本机 `.workbuddy/memory/MEMORY.md`（gitignored，仅 WorkBuddy 可见）记着「不碰数据层」「不新增依赖」「PR 后不自动合并，等用户手动 merge」，`AGENTS.md` 一条都没有，且写的是「PM 过硬门禁 → 合并」 |
| 9 | superpowers 流程与 `AGENTS.md` 重叠 | `using-superpowers` 要求「1% 可能也必须调用」，brainstorming 有硬门槛，writing-plans 落 `docs/superpowers/plans/`，SDD 另起台账，worktrees 与「分支开发」相悖 |

另有两项不属于 `AGENTS.md`、放进 §6 二档建议：`@visual` 用例是截图生成器（输出目录硬编码到 `docs/e2e-screenshots/`，每跑一次重写全部留档）；`docs/ai-review/*.md` 内嵌了另一台机器的 `file:///Users/1024/...` 绝对链接。

## 3. 改动点

级别：**S**（只改文档与 `.gitignore`，不改任何运行时代码）。

### 3.1 `AGENTS.md` 整体替换为 v2

全文见附录 A。相对 v1 的结构性变化：

1. 删去 `dev-loop`、retro-log 的引用，流程改为自包含。
2. 「用 `code-review` 技能双轴审」改为内嵌审阅准则（§3）。
3. 五角色流水线改为 S / M / L 三级（§2）；独立测试代理只在 L 级保留。
4. 合并门禁改为「以 CI 为准」，不再手抄命令清单（§4）。
5. 把三条本机边界收进硬约束：不新增依赖、不碰数据层、合并权归用户。
6. backlog 从 `AGENTS.md` 移除，指向 `TODO.md`。
7. 新增「技能使用约定」（§8），显式说明 superpowers 哪些不用、哪些可参考。
8. 决策记录保留原有四条原文，末尾追加 2026-12-12（AI 审查落地）与 2026-12-18（协议 v2）两条。

### 3.2 `.gitignore`

在末尾追加：

```
# superpowers 子代理开发的过程笔记（台账、brief、审阅包），不入库
.superpowers/
```

与 `TODO.md`「工作区里不要入库的本地文件」一致，顺带让 `git status` 不再一直显示它是未跟踪目录。

### 3.3 `app/README.md` 两处

- 「推送到 `main` 分支自动构建部署（`.github/workflows/deploy.yml`）。」→「推送到 `main` 分支后自动构建部署（`.github/workflows/ci.yml` 的 `deploy` job，需 `check` 与 `e2e` 都通过）。」`deploy.yml` 并不存在。
- 「常用命令」代码块在 `npm run lint` 之后补三行：`npm run test`（单元测试）、`npm run test:types`（测试与 e2e 的类型检查）、`npm run test:e2e`（Playwright 冒烟）。

### 3.4 `TODO.md` 一行

「触发前不做」下的「与 `AGENTS.md` backlog 一致（2026-11-14 路线评审）：」→「backlog 以本文件为唯一权威（2026-11-14 路线评审裁定，`AGENTS.md` 只做指引）：」。否则 `AGENTS.md` 删掉 backlog 之后这里成为悬空引用。

## 4. 边界（明确不做）

- 不改 `app/src/`、`app/e2e/`、`.github/workflows/` 的任何文件。
- 不改 `README.md`（单测口径的取舍见 §6 B1，另行决定）。
- 不动用户级配置：不卸载或禁用 superpowers / code-review 插件，不删 `~/.zcode/skills`、`~/.agents/skills` 下的任何技能。
- 不清理远端分支，不合并本 PR。
- 不做应用架构重构（§2.1）。

## 5. 规则变化清单（合并前请用户逐条确认）

| # | v1 | v2 | 依据 |
|---|---|---|---|
| 1 | 每个任务研发、测试必须是不同代理 | M 级由研发自己写测试；L 级才加独立测试代理 | CI 在 PR 上必跑全量，独立审阅仍在 |
| 2 | PM 过硬门禁 → 合并 PR | 用户合并，除非当次明确授权 | 用户此前在本机 WorkBuddy 记忆里的明确要求；v1 与之冲突，以用户要求为准 |
| 3 | 门禁清单手抄在 `AGENTS.md`，本地 `@smoke` 连跑 3 次 | 以 `ci.yml` 为准；本地只跑快检 | CI 已含 `@smoke` ×3 + `@offline`，且新加了 `test:types` |
| 4 | 无 | 不新增依赖、不碰数据层（除非方案授权） | 同 #2 的来源，收进仓库后换工具、换机器都能看到 |
| 5 | backlog 在 `AGENTS.md` 与 `TODO.md` 各有一份 | 只在 `TODO.md` | 两份已经开始漂移 |

## 6. 二档建议（不在本 PR，待用户挑选）

| # | 建议 | 收益 |
|---|---|---|
| B1 | `README.md` 不再手抄单测数：badge 换 CI 徽章，数字只出现在方案回填与 PR 描述里 | 去掉收尾第 2 条的后半句；近两天有 4 个提交只为同步这个数字 |
| B2 | `@visual` 输出目录改走环境变量，默认落到已忽略的 `app/test-results/shots/`，留档时才指定 `docs/e2e-screenshots/<任务>` | 消除「提交前 `git checkout` 无关 PNG」这道手工工序 |
| B3 | CI 的 `e2e` 去掉 `needs: check`，与 `check` 并行（`deploy` 仍依赖两者） | 每次反馈少等一个 `check` 的时长 |
| B4 | 全局技能去重：`~/.zcode/skills/lark-*` 与 `~/.agents/skills/lark-*` 完全重复 | 每个会话的技能列表少 27 条，少占上下文 |
| B5 | 残留清理：删未被引用的 `tw-animate-css`；`kimi-plugin-inspect-react` 若不再用 Kimi 可移除；`review-2026-11-03/` 挪进 `docs/reviews/`；删 3 个已合并远端分支并修正 `TODO.md`「远程只剩 main」 | 减少误导 |
| B6 | `docs/ai-review/*.md` 里的 `file:///Users/1024/...` 改为仓库相对路径 | 换机器或在 GitHub 上不再是死链 |
| B7 | 架构侧（触发制）：`store.ts` 拆出记组纯函数与同步引擎并解掉 `store ↔ sync` 循环引用；口径收敛（FE-C3）；`noUncheckedIndexedAccess` + Supabase `Database` 泛型 | 绑定到既有触发条件（完整历史页 / T7b）或下一次 L 级数据层任务一并做 |

## 7. 验收标准

- [x] `AGENTS.md` 与附录 A 逐字一致（去掉代码块围栏后 diff 为空）
- [x] `AGENTS.md` 中 `dev-loop`、`retro-log`、`code-review` 不再作为流程依赖出现：`dev-loop` 与 `retro-log` 各只在 2026-12-18 决策记录里出现 1 次，`code-review` 只在 §8「不使用」说明与该条决策记录里共出现 2 次
- [x] `AGENTS.md` 引用的路径与符号都存在：`TODO.md`、`README.md`、`docs/`、`.github/workflows/ci.yml`、`app/src/lib/store.ts`、`app/src/lib/sync.ts`、`app/supabase/schema.sql`、`fitupLocalKeys`（`app/src/lib/account.ts`）
- [x] 决策记录保留 2026-11-14（两条）、2026-11-28、2026-12-11 四条原文，末尾新增两条
- [x] `.gitignore` 含 `.superpowers/`，`git status` 不再显示它
- [x] `app/README.md`、`TODO.md` 按 §3.3 / §3.4 修改，无其他改动
- [x] PR 的 diff 只含 5 个文件：`AGENTS.md`、本方案文档、`.gitignore`、`app/README.md`、`TODO.md`
- [x] PR 已开、未合并；CI 结论如实回填：`check` ❌ 失败两次（run 50204764658，初跑 1m31s + 授权重跑 1 次 1m09s），同一用例 `src/test/p2Batch5.test.tsx > WeeklyPlan 取消勾选时移除 checks 键而非保留 false` 报 `TestingLibraryElementError: Found multiple elements with the text: 热身：开合跳 + 目标肌群动态拉伸`；`e2e`、`deploy` 因依赖 `check` 被跳过。本分支 `app/` 代码与 fdd35cf 逐字节一致（该 commit 2026-12-13 完整 CI ✅，run 49073506569），判定为与本 PR 无关的日期相关/偶发单测失败，待另行修复。
- [x] `git diff --check origin/main...HEAD` 无输出

## 8. 风险

- **规则变化需要用户确认**：§5 的五条都写在 PR 描述里，不确认就不合并。
- **v2 与旧习惯的过渡期**：其他工具、其他机器上的会话在合并前仍按 v1 行事，合并后自动切换，无需额外动作。
- **CI 偶发**：PR #71 起 e2e 在 PR 与 main 都跑并阻断部署，mock 或弱网用例若偶发失败会阻塞合并；与本任务无关，如实记录即可。

---

## 附录 A：`AGENTS.md` v2 全文

以下代码块内容即新文件全文（围栏本身不属于文件内容）：

````markdown
# FitUp 协作协议(工作区级,所有会话与子代理遵循)

> 本文件是流程的唯一权威,且自包含——不依赖任何外部技能。与其他技能(如 superpowers)的流程冲突时,以本文件为准,取舍见 §8。

## 0. 新会话先读

1. 本文件——规则
2. `TODO.md`——待办、边界、当前状态(进度的唯一权威)
3. `README.md`「更新日志」——最近做了什么

各任务的方案与验收记录在 `docs/YYYY-MM-DD-<任务>-plan.md`,这里不重复。

## 1. 角色

- **PM(决策主脑)**:主会话担任,用高档模型。负责需求裁决、定方案、分派、验收门禁、风险叫停;不写实现、不写测试。
- **产品**:PM 兼任,产出/定稿方案文档。
- **研发**:一个独立的实现会话或子代理,用 Flash 档模型(省额度,型号见 `~/.zcode/AGENTS.md`)。只按方案实现,不自行扩大范围;自己写测试、跑本地快检、如实报告结果。
- **审阅**:一个没参与实现的上下文(新会话或子代理),用高档模型,按 §3 双轴审。
- **测试(仅 L 级)**:必须与研发是不同代理,负责补测、变异验证与全量 e2e。
- **合并**:由用户执行;除非用户在当次任务里明确授权 PM 合并。

## 2. 按规模走流程

| 级 | 判定 | 流程 |
|---|---|---|
| **S** | 只改文档/配置;或代码不超过 3 个文件且不改运行时行为 | PM 定方案 → 研发落地 → CI 绿 → PM 自看 diff → 请用户合并(免独立审阅) |
| **M** | 常规功能/修复,不碰 §4-4 的数据层 | 方案 → 研发(实现 + 测试 + 快检)→ 独立审阅 → P0/P1 修完 → CI 绿 → 用户合并 → 回填 |
| **L** | 碰数据层、离线同步、登录鉴权、视觉;或一次改动达到 10 个文件 | M 的全部,另加独立测试代理补测、变异验证、全量跑 e2e |

- 定不准级别时按高一级走。
- 本地只跑快检:`npm run lint` / `test:types` / `test` / `build`。e2e 交给 CI;改到 `e2e/`、离线或同步逻辑时,推送前本地先跑对应 tag 一次。

## 3. 方案、提交与审阅

**方案先行,用户确认后开工。**

- M / L:必须有 `docs/YYYY-MM-DD-<slug>-plan.md`,四段齐全——目标、改动点、边界(明确不做)、验收标准(含验证步骤)。
- S:在会话里写同样四段的五行方案即可,不必落文档。

**分支与提交。**

- 从最新 `main` 切分支,一个任务一个分支;分支与 commit 用 `feat:` / `fix:` / `chore:` / `docs:` / `refactor:` 前缀,commit 另有 `test:`。
- 实现与文档分开提交;红灯测试先行时 `test:` 提交排在对应 `feat:` / `fix:` 之前。

**交接(PM → 研发)。** 固定四段:目标、方案路径、验收条件、要回传的测试结果。研发做完回到 PM 会话对照审查。

**审阅(双轴,P0–P3)。**

- 审阅者只读两样:方案文档、分支 diff(`git diff main...<分支>` 导出到文件交给它);不改代码,不替研发跑测试。
- Standards 轴:是否守住 §4 硬约束与仓库既定模式(纯函数放 `lib/`,组件文件只导出组件);测试是否真的断言了验收条件。
- Spec 轴:逐条对照方案的「改动点」与「明确不做」。少做是缺口,多做是越界。
- 分级:P0 数据丢失 / 安全 / 主流程不可用;P1 主流程缺陷或越界;P2 应修;P3 可选。
- P0 / P1 修完才可合并,修复后复审;P2 / P3 由 PM 裁定,裁定写进 PR 描述。
- 不在审阅任务里预先告诉审阅者「哪里不用报」,也不预先给问题定级。

## 4. 硬约束与合并门禁

任何级别都不得违反:

1. 云端读取失败(`loadError`)期间,禁止自动 upsert 云端。
2. 不新增 localStorage key;不破坏 `fitupLocalKeys()` 的删除权。
3. 不新增依赖;确需新增,先写进方案并经用户确认。
4. 不碰数据层——`CloudState` / `useCloudStorage`(`app/src/lib/store.ts`)、`sync.ts`、`app/supabase/schema.sql`、RLS——除非方案明确授权;授权了按 L 级走。
5. 不提交密钥。`.env*`(除 `.env.example`)、`.zcode/`、`.superpowers/`、`docs/code-map/` 不入库。

合并门禁 = PR 上 CI 全绿 + 审阅 P0 / P1 清零。CI 跑什么以 `.github/workflows/ci.yml` 为准(现为 `lint` / `test:types` / `test` / `build` / e2e `@smoke` ×3 + `@offline`);改 CI 即改门禁,本文件不重复维护命令清单。

## 5. 视觉类改动

- 390 / 1440 × 深浅色截图齐全,留档 `docs/e2e-screenshots/<日期或任务>/`;深色固定的页面可在方案里声明豁免。
- `@visual` 用例是截图生成器:`npm run test:visual` 会重写全部既有留档。提交前核对 `git status`,只留本任务的截图,其余 `git checkout` 还原。
- 本地跑带 tag 的 suite 时确认用例数不为 0——出现 `No tests found` 视为没跑。

## 6. 收尾(保持最小)

1. 方案文档回填:PR 号、验收结果、偏离项(没做的如实标注)。
2. `README.md` 更新日志加一段;单测数变了就同步 README 里的口径(badge、技术栈表、常用命令、目录树)。
3. `TODO.md`:只在待办、边界或当前状态变化时更新。
4. 本文件末尾的决策记录:只记改变规则、方向或边界的决定,一行加理由;不记任务流水。
5. 想沉淀到 `~/.zcode/AGENTS.md` 的普适教训,提给用户决定。

## 7. 边界与 backlog

以 `TODO.md` 为唯一权威(「触发前不做」「已决定不做」),本文件不重复维护。

## 8. 技能使用约定

- 流程以本文件为准。superpowers 的 brainstorming / writing-plans / subagent-driven-development / using-git-worktrees 与 §2–§3 重叠或冲突(方案落点、worktree、台账),在本仓库不使用。
- 可按需当方法参考:`systematic-debugging`(先找根因)、`test-driven-development`(红 → 绿 → 提交)、`verification-before-completion`(声称完成前先验证)。
- `/code-review` 插件面向 Claude Code,会往 PR 发公开评论,不用于本仓库的审阅。
- ZCode 原生 plan mode 可用来定方案;M / L 定稿后仍按 §3 落 `docs/` 方案文档。

## 决策记录(按时间追加,只增不改)

- 2026-11-14 · 路线评审(PM):「1 → 3」方向通过,3 拆为 3a(迷你趋势,排期做)+ 3b(完整历史页,触发做);PWA 维持触发制。理由:数据不足时做完整历史页是空页面;T8 刚把导航 5 收 3,不再新增页面级信息架构。
- 2026-11-14 · T9 首轮流水线:审阅 P2(keyOf 在 BodyData 与 weightChart 重复)裁定修复入库;commit 前缀白名单扩为 feat/fix/chore/test/docs/refactor;Spec 轴「空态断言代替字面 1 点断言」裁定接受(与方案 §2.3 自洽)。
- 2026-11-28 · 登录文案区分新老用户(PR #69):审阅 P2(测试夹具 stubThrowingLocalStorage 18 行两文件逐字重复)裁定修复入库(refactor fff57a2 → src/test/helpers.ts);固定深色 Auth 页的深浅色截图门禁按方案声明豁免;新教训——跑 `test:visual` 会重生成全部既有留档 PNG(像素级噪声),提交前须 `git checkout` 无关 PNG,只留本任务新增产物。
- 2026-12-11 · Keep-alive 心跳加固(PR #70):免费版项目 12-05 前后被自动暂停,「每日 1 次匿名只读 GET 防暂停」旧口径被证伪(官方现行规则=过去一周数据库活动足够,门槛不公开且不保证,仅 Pro 有硬保证)。改为每 6 小时向单行心跳表 keepalive_ping 真实 upsert + 读回校验;anon 可写面收窄到固定一行(无 delete 策略)。审阅 P2(探针正文读取超时逃逸)修复入库;P3 run_id 长度上限裁定不加(建表 SQL 可能已被用户执行,改约束需重建表,单行表收益趋零);SQL 幂等以旁证验收(首次执行成功+幂等模式+探针实测三策略走通);新教训——`src/test/turnstile.test.tsx` 偶发 unhandled exception 已三次随机卡 CI(437 全过但 vitest 退出码 1),修复另立高优待办。
- 2026-12-12 · AI 产品审查落地(PR #71–#73):按 `docs/ai-review/07-improvement-roadmap.md` 完成 P0–P2 各批次,P3 留待触发。CI 随之变化:新增 `npm run test:types`;e2e 在 PR 与 main 都跑(`@smoke` ×3 + `@offline`)并阻断部署。`turnstile.test.tsx` 偶发异常已在批次 4 修复。
- 2026-12-18 · 协议 v2(PM):`AGENTS.md` 改为自包含——删去已不存在的 `dev-loop` 技能与其 retro-log 约定;「`code-review` 技能双轴审」改为内嵌审阅准则(该插件实为面向 Claude Code 的 PR 评论命令);五角色流水线按 S / M / L 分级,常规任务不再强制独立测试代理,由 CI 与独立审阅兜底;合并权明确归用户;合并门禁改为以 CI 为准;把只存在于本机 WorkBuddy 记忆里的三条边界(不碰数据层、不新增依赖、不自动合并)收进仓库。理由:流程层依赖的技能已随工具更迭消失,重簿记在多工具、多机器下已出现漏记。方案与证据:`docs/2026-12-18-agents-protocol-v2-plan.md`。
````
