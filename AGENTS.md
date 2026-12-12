# FitUp 多角色协作协议(工作区级,所有会话与子代理遵循)

> 流程骨架源自全局 dev-loop 技能(7 阶段闭环 + 自优化协议),本文件只放项目个性:角色→子代理映射、硬门禁、backlog、决策记录。任务收尾按 dev-loop 自优化协议:普适教训写回技能的 retro-log,项目教训追加到下方决策记录。

## 角色

- **项目经理(PM,决策主脑)**:主会话担任。不写实现、不写测试;负责需求裁决、任务分派、验收门禁、风险叫停、决策记录。
- **产品**:PM 兼任。产出/定稿 `docs/YYYY-MM-DD-*-plan.md` 方案文档;每个任务必须先有方案(目标、改动点、边界「明确不做」、验收标准)再开工。
- **研发**:general-purpose 子代理,每任务一个、独立分支(`feat:/fix:/chore/` 前缀)。只按方案实现,不自行扩大范围;commit 信息用 `feat:` / `fix:` / `chore:` / `test:` / `docs:` / `refactor:` 前缀,多角色流水线下按角色/性质分开 commit(如实现与测试各一个)。
- **测试**:general-purpose 子代理,**必须与研发不同代理**(不许自己测自己)。负责新增/补齐单测,并完整跑 `npm run lint` / `test` / `build` / `test:e2e`(`@smoke` 连跑 3 次),涉及离线/视觉改动加跑 `test:offline` / `test:visual`;如实报告结果,失败就是失败,不粉饰。
- **审阅**:用 `code-review` 技能对 `main..<分支>` 做 Standards(仓库规范)与 Spec(方案符合性)双轴审;意见分级 P0-P3,P0/P1 修完才可合并。

## 流程(每个任务)

1. 产品出方案 → PM 定稿(没有方案不开工)
2. 研发 agent 分支实现
3. 测试 agent 补测 + 全量跑
4. 审阅双轴审 → P0/P1 修完
5. PM 过硬门禁 → 合并 PR → 回填方案文档(PR 号 + 验收结果)

## 硬门禁(任一不过不得合并)

- `lint` 0 error;`test` 全绿;`build` 通过
- e2e `@smoke` 连跑 3 次全绿;涉及离线/视觉改动跑对应 suite,不出现 `No tests found`
- 视觉类改动:390 / 1440 × 深浅色截图齐全,留档 `docs/e2e-screenshots/`
- 仓库三条硬约束:读失败期间禁止自动 upsert 云端;不新增 localStorage key;不破坏 `fitupLocalKeys()` 删除权
- 单测数变化同步 README 四处口径(badge、技术栈表、常用命令、更新日志)

## 当前 backlog(优先级序,沿用 T 编号)

1. **T9 · 趋势图 X 轴按天聚合** —— ✅ 已完成(PR #58,方案 `docs/2026-11-14-t9-chart-day-aggregation-plan.md`)
2. **T10 · 记组弹窗迷你趋势 + PR 标记** —— ✅ 已完成(PR #64,方案 `docs/2026-11-19-t10-setlog-mini-trend-plan.md`)
3. **完整历史页**(原候选 3b):触发条件 = 任一用户任一动作 `setLogs` 逼近 `EXERCISE_LOG_CAP=30` 条,或训练日历跨度 ≥ 8 周;触发前不做
4. **PWA / SW 应用壳离线**(原候选 2):触发条件 = 移动端占比明显上升,或用户主动问「能否装到手机」;触发前不做

## 决策记录

- 2026-11-14 · 路线评审(PM):「1 → 3」方向通过,3 拆为 3a(迷你趋势,排期做)+ 3b(完整历史页,触发做);PWA 维持触发制。理由:数据不足时做完整历史页是空页面;T8 刚把导航 5 收 3,不再新增页面级信息架构。
- 2026-11-14 · T9 首轮流水线:审阅 P2(keyOf 在 BodyData 与 weightChart 重复)裁定修复入库;commit 前缀白名单扩为 feat/fix/chore/test/docs/refactor;Spec 轴「空态断言代替字面 1 点断言」裁定接受(与方案 §2.3 自洽)。
- 2026-11-28 · 登录文案区分新老用户(PR #69):审阅 P2(测试夹具 stubThrowingLocalStorage 18 行两文件逐字重复)裁定修复入库(refactor fff57a2 → src/test/helpers.ts);固定深色 Auth 页的深浅色截图门禁按方案声明豁免;新教训——跑 `test:visual` 会重生成全部既有留档 PNG(像素级噪声),提交前须 `git checkout` 无关 PNG,只留本任务新增产物。
- 2026-12-11 · Keep-alive 心跳加固(PR #70):免费版项目 12-05 前后被自动暂停,「每日 1 次匿名只读 GET 防暂停」旧口径被证伪(官方现行规则=过去一周数据库活动足够,门槛不公开且不保证,仅 Pro 有硬保证)。改为每 6 小时向单行心跳表 keepalive_ping 真实 upsert + 读回校验;anon 可写面收窄到固定一行(无 delete 策略)。审阅 P2(探针正文读取超时逃逸)修复入库;P3 run_id 长度上限裁定不加(建表 SQL 可能已被用户执行,改约束需重建表,单行表收益趋零);SQL 幂等以旁证验收(首次执行成功+幂等模式+探针实测三策略走通);新教训——`src/test/turnstile.test.tsx` 偶发 unhandled exception 已三次随机卡 CI(437 全过但 vitest 退出码 1),修复另立高优待办。
