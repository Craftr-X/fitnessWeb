# FitUp 产品经理审查报告（01-pm-review）

> 审查角色：产品经理（PM）  
> 审查时间：2026-12-12  
> 审查基线：`main`（`fb01bf8`），严格遵循 `AGENTS.md` 硬约束与 `TODO.md` 已裁定边界（不提前做完整历史页、PWA、T7b 分表合并、照片对比报告）。

---

## 一、确定问题（Confirmed Issues）

### PM-C1 · 读失败期间自动跨周推进会污染脏标记并在「重试」时覆盖云端【P0】
- **位置**：`app/src/pages/Home.tsx:100-118`（`rolledOver`、`useEffect`）；`app/src/lib/store.ts:680-689, 733-737, 767-781`
- **代码证据**：`store.ts:682-688` 在首次拉取云端失败时置 `loadError` 并设 `ready = true`，用本地缓存先渲染。但 `Home.tsx:102` 仅判 `if (!ready || rolledOver.current || needsOnboardingVal) return`，未检查 `loadError`。若设备 A 的旧缓存跨周且首屏断网，即使用户零操作，`Home.tsx:110` 也会执行 `setWeekPlan(next)`，触发 `store.ts:734` 调用 `markCloudDirty(userId)`；后续点「重试」（`store.ts:767`）会以 `dirty` 为由整份重推，反向覆盖云端新周数据。
- **用户影响**：多端用户断网/弱网打开应用，即便未做任何编辑，恢复联网或重试也可能抹掉另一台设备已记录的训练数据。
- **改进方案**：在 `Home.tsx:102` 增加 `|| loadError` 守卫并将 `loadError` 纳入依赖，待云端成功拉取（或显式脱离 `loadError`）后再评估跨周。
- **风险与工作量**：极低风险 · 极小工作量（<0.5 人天，含 1 条单测）。

### PM-C2 · 「今日」页两处卡片的「本周完成度」与「训练天数」口径冲突【P1】
- **位置**：`app/src/lib/store.ts:338-363`（`calcWeekProgress`）；`app/src/lib/weekCompare.ts:45-55`（`compareWeeks`）；`app/src/sections/Overview.tsx:250-275`；`app/src/sections/WeeklyPlan.tsx:642-657, 836-838`
- **代码证据**：`calcWeekProgress`（`store.ts:348`）显式跳过 `day.type === 'rest'`，因此 `TodayHero` 进度环与打勾圆点不含休息日；而 `compareWeeks`（`weekCompare.ts:45-53`）未排除 `rest` 日，把休息日的「充足睡眠 / 散步 / 填写本周反馈」计入 `total` 和 `trainedDayIdx`；同时 `WeeklyPlan.tsx:647` 允许勾选休息日项目并通过 `bumpActivity` 计为日历训练日。
- **用户影响**：同一屏的「今日」Tab 中，顶部 `TodayHero` 与下方「本周 vs 上周」卡片对本周完成度%和训练天数给出不同数字，用户难以信任数据统计。
- **改进方案**：`compareWeeks` 直接复用 `calcWeekProgress(weekPlan, checks)` 计算本周完成度与训练日；`WeeklyPlan` 中勾选休息日条目时不计为力量/运动「训练天数」（或仅在计划内区分主动恢复打勾）。
- **风险与工作量**：低风险 · 小工作量（0.5 人天，同步更新 `weekCompare.test.ts`）。

### PM-C3 · 从 `TodayHero` 跳转「计划」页后，目标日卡被锁死无法收起【P1】
- **位置**：`app/src/sections/WeeklyPlan.tsx:555-559, 584-589, 811-816`
- **代码证据**：`focusDi = focusToken ? (focusDayIdx ?? todayIdx) : null`（L585），`visibleExpanded`（L586-589）在渲染期强行把 `focusDi` 并入展开列表：`!expandedDays.includes(focusDi) ? [...expandedDays, focusDi] : expandedDays`。用户点标题触发 `toggleDay(focusDi)` 删掉 `focusDi` 后，下次渲染又被 `visibleExpanded` 强行拼回。
- **用户影响**：通过「开始今日训练」进入「计划」页后，用户永远无法折叠当日训练卡片。
- **改进方案**：用 `lastTokenRef` 或在 `Home` / `WeeklyPlan` 只对新增的 `focusToken` 执行一次 `setExpandedDays` 并入 `focusDi`，后续折叠完全交由 `toggleDay` 控制。
- **风险与工作量**：极低风险 · 极小工作量（<0.5 人天）。

### PM-C4 · 「换一个动作」候选池与当日训练列表完全重合，替换即产生同日重复动作【P1】
- **位置**：`app/src/lib/planEngine.ts:451-470, 839-857`（`buildStrengthDay`、`listAlternatives`）；`app/src/sections/WeeklyPlan.tsx:494-548, 603-622, 1008-1036`
- **代码证据**：`buildStrengthDay` 直接把 `poolFor(group, equipment)` 过滤伤病后的全部种子放入当天；`listAlternatives` 读取同一个池，仅排除当前 `excludeName`。且 `setLogs` 按 `ex.name` 索引（`WeeklyPlan.tsx:984, 995`），一旦替换成当天已在练的动作，两个槽位同日共享同一份记录。
- **用户影响**：想换掉某动作时，候选里全是今天已经在练的其它动作；换完之后同一天出现两个相同动作且文案未说明「仅本周生效」。
- **改进方案**：为 `POOL` 每个肌群×器械补足至少 1–2 个独立备选动作（并在 `demos.ts` 配齐示范），`listAlternatives` 排除当日已存在的所有动作名 `excludeNames`；弹窗说明补充「仅本周生效」。
- **风险与工作量**：中低风险 · 中工作量（1 人天，需同步维护 `demos.ts` 与覆盖单测）。

### PM-C5 · 默认 3 天（推/拉/腿）和 2 天（全身）分化下，反馈「酸痛减量」完全失效【P1】
- **位置**：`app/src/lib/planEngine.ts:91-107, 614-620, 627-629, 678-700`（`splitMuscleGroups`、`SORENESS_GROUP`、`applyFeedbackToDays`）；`app/src/pages/Onboarding.tsx:83`
- **代码证据**：Onboarding 默认 `trainDaysPerWeek = 3`，生成 `'push' | 'pull' | 'legs' | 'core'`；2 天生成 `'fullbody'`。但 `SORENESS_GROUP`（L614-620）只映射单肌群 `'chest' | 'back' | 'shoulder' | 'arms' | 'legs'`，导致 `applyFeedbackToDays`（L690-691）在 `push`/`pull`/`fullbody` 日永远无法命中胸/背/肩/手臂酸痛。
- **用户影响**：默认 3 天、2 天及 4 天（手臂）用户填写局部酸痛后，下周训练量完全不会按反馈减量，智能反馈名不副实。
- **改进方案**：把 `SORENESS_GROUP` 扩展为酸痛部位到受影响肌群集合的一对多映射（如 `胸 → ['chest', 'push', 'fullbody']`、`背 → ['back', 'pull', 'fullbody']`、`肩 → ['shoulder', 'push', 'fullbody']`、`手臂 → ['arms', 'push', 'pull', 'chest', 'back', 'fullbody']`、`腿 → ['legs', 'fullbody']`）。
- **风险与工作量**：极低风险 · 小工作量（0.5 人天，需补单测覆盖 2/3/4/5 天酸痛减量）。

### PM-C6 · 「我的蜕变」坚持周数口径与 `TodayHero` 矛盾，未填反馈会显示「已坚持 0 周」【P1】
- **位置**：`app/src/lib/transformation.ts:17, 86`（`computeTransformation`）；`app/src/components/TransformationDialog.tsx:71, 177`；`app/src/sections/Overview.tsx:147`；对比 `app/src/components/TodayHero.tsx:18-19`
- **代码证据**：`Overview.tsx:147` 解锁蜕变按钮的条件是 `weekPlan.week >= 4 && weights.length >= 2`（不要求填反馈）；`TodayHero` 已改为读 `weekPlan.week`，但 `transformation.ts:86` 仍写死 `const weeksPersisted = feedbacks.length`。
- **用户影响**：坚持 4 周以上但未填写周反馈的用户，首页写「计划周数 4」，打开蜕变报告与可下载海报却赫然写着「已坚持 0 周」。
- **改进方案**：`weeksPersisted` 统一取 `Math.max(weekPlan.week, feedbacks.length)`，仅将 `feedbackCount` 用于「平均完成率」等反馈统计。
- **风险与工作量**：极低风险 · 极小工作量（<0.5 人天）。

### PM-C7 · 引导第 1 步「先看计划」跳过校验，且主按钮容易把减脂/健身房用户锁死在「增肌+徒手」默认计划【P1】
- **位置**：`app/src/pages/Onboarding.tsx:76-88, 93-95, 143-157, 169-193, 464-469`
- **代码证据**：`previewQuick()`（L154-157）直接调用 `makeProfile()` 而不校验 `isBasicsValid`；同时 `draft` 默认 `weightGoal: 'gain'`、`equipment: 'none'`、`trainDaysPerWeek: 3`，预览卡却将实心主按钮设为「开始第 1 周」（L188-192，点击直接完成引导并设 `onboarded: true`），「继续完善偏好」反而是次级 `outline` 按钮。
- **用户影响**：想提前看效果的减脂或健身房新用户，极易跳过校验或误点主按钮直接结束引导，被套进目标与器械均不匹配的计划中。
- **改进方案**：`previewQuick()` 先校验 `isBasicsValid`；当 `preview.quick === true` 时将「继续完善偏好」设为实心主按钮，在预览顶部注明当前基于默认画像预览。
- **风险与工作量**：极低风险 · 小工作量（0.5 人天）。

### PM-C8 · 周末新用户首次进入即被催「周日复盘」，且英雄卡引导去练已过去的本周一【P1】
- **位置**：`app/src/components/TodayHero.tsx:59-75`；`app/src/lib/store.ts:434-446`（`nextTrainDayIndex`）；`app/src/sections/WeeklyPlan.tsx:683-713`（`showSundayReminder`）
- **代码证据**：周六/周日访问时，`nextTrainDayIndex(weekPlan.days, todayIdx + 1)` 找不到后续训练日于是回绕到 `0`（本周一）；`showSundayReminder`（`WeeklyPlan.tsx:684`）仅判断 `new Date().getDay() === 0 && weekPlan.startDate === currentMonday()`，导致周日刚注册完毕的 0 打卡新用户一进计划页就看到橙色催交反馈与生成下周横幅。
- **用户影响**：周末注册的新用户首日体验割裂（零训练就被催复盘、CTA 指向 6 天前的周一，次日周一又立即跨周到第 2 周）。
- **改进方案**：第 1 周且 `done === 0` 时周日不显示催促横幅（或改温和预览引导）；`nextTrainIdx < todayIdx` 时明确提示「本周接近尾声，可提前预览下周安排」。
- **风险与工作量**：低风险 · 小工作量（0.5 人天）。

### PM-C9 · 记组弹窗首次预填 `0` 阻断手机输入；身体数据趋势文案硬编码「增肌」【P2】
- **位置**：`app/src/sections/WeeklyPlan.tsx:169-174, 196-197`；`app/src/sections/BodyData.tsx:328-330`；`app/src/sections/Overview.tsx:189-196`
- **代码证据**：`WeeklyPlan.tsx:173` 无历史时填 `{ weightKg: weighted ? 0 : null, reps: 0 }` 导致手机端每行先删 `0` 且挡住 `placeholder`；`BodyData.tsx:329` 写死 `"增肌期理想节奏：体重每周上涨约 0.1-0.25 kg"`；`Overview.tsx:194` `Number(e.target.value) || p.heightCm` 使身高无法退格清空重输。
- **用户影响**：高频记组操作繁琐易出错；减脂用户看到增肌提示产生困惑；修改身高体验卡顿。
- **改进方案**：无历史时初始组用 `null` 露出提示占位符；`BodyData.tsx:329` 随 `weightGoal` 切换文案；`Overview` 身高用草稿态 + 合法范围校验。
- **风险与工作量**：极低风险 · 小工作量（0.5 人天）。

### PM-C10 · 「重新定制计划」无重置预警，且引导内改写的体重不会更新首页仪表盘【P2】
- **位置**：`app/src/pages/Home.tsx:155-159, 179-186`；`app/src/lib/store.ts:104-112`（`mergeOnboardingWeight`）；`app/src/sections/Overview.tsx:147, 422-439`
- **代码证据**：`handleRebuild`（`Home.tsx:179-186`）会把周数重置为第 1 周并 `setChecks({})`，同时使 `weekPlan.week >= 4` 控制的「我的蜕变」按钮突然消失 3 周，但弹窗内没有任何提示；并且 `syncWeightFromProfile` 调用 `mergeOnboardingWeight`，在 `weights.length >= 1` 时直接忽略新填体重。
- **用户影响**：老用户重新定制时修改了当前体重却发现首页与营养目标仍用旧体重；突然清空本周进度且蜕变入口消失造成惊吓。
- **改进方案**：重定制模式显示明确的重置范围说明；若重定制修改后的体重与 `latestWeight` 不同，追加/更新一条今日体重记录。
- **风险与工作量**：低风险 · 小工作量（0.5 人天）。

---

## 二、潜在风险（Potential Risks）

### PM-R1 · OTP「换个邮箱」被全局 60s 冷却拦截
- **位置**：`app/src/pages/Auth.tsx:18, 184-187, 259-264`
- **分析**：冷却时间保存在单一 `fitup:otp-cooldown-until` 中，用户输错邮箱后点「← 换个邮箱」重发会立刻被 60s 冷却拦截，影响新用户转化。建议冷却按 `{ email, until }` 绑定具体邮箱，仅限制同邮箱重发。

### PM-R2 · 动作替换读取当前周而非上周的反馈难度
- **位置**：`app/src/sections/WeeklyPlan.tsx:1020`（对比 `Home.tsx:108`, `WeeklyPlan.tsx:578`）
- **分析**：第 1020 行传入 `findWeekFeedback(feedbacks, weekPlan.week, ...)` 而非 `weekPlan.week - 1`。在第 `N` 周替换动作时若未填本周反馈，丢失了第 `N-1` 周的难度降阶上下文。

### PM-R3 · 跨设备/多周停练回归直接跳阶加量且引导「补练」无落点
- **位置**：`app/src/pages/Home.tsx:107-116`；`app/src/lib/planEngine.ts:46-70`
- **分析**：中断 4 周后回归直接进入 `week + 4`，瞬间获得高组高次，增加受伤风险；且 toast 文案「可按需补练」没有对应功能页面，容易让用户误寻入口。

### PM-R4 · 训练日顺延缺乏误触保护且「沿用本周」复制顺延状态、不清理草稿
- **位置**：`app/src/sections/WeeklyPlan.tsx:626-640, 659-681, 845-857`；`app/src/lib/planEngine.ts:817-826`
- **分析**：没有可用休息日（6 天练/5 天+运动）时仍展示顺延按钮；点击无二次确认直接清当周打卡；`copyWeekPlanFromProfile` 忽略来源 `plan.startDate` 固定按 `new Date() + 7` 算周一，连续提前生成两周会导致 `startDate` 重复，且切换下周未清 `feedbackDraft`。

### PM-R5 · 跨器械/跨分化动作命名不统一导致 `setLogs` 历史与 PR 断链
- **位置**：`app/src/lib/planEngine.ts:139-140, 178, 241, 263, 284-285`；`app/src/sections/WeeklyPlan.tsx:974`
- **分析**：例如 `'哑铃卧推'` vs `'哑铃卧推（地板/凳子）'`、`'肩上推举'` vs `'杠铃/哑铃肩上推举'`。换器械或改练天数后，因按 `ex.name` 精确索引，原有历史重量与 PR 无法关联。

### PM-R6 · 反馈差量预览在「已达 2 组下限」时误报无调整，且提交后重开不可见已填内容
- **位置**：`app/src/sections/Feedback.tsx:45-50, 84-90, 221`；`app/src/lib/planEngine.ts:660-669`
- **分析**：减脂目标本身已降至 2 组下限时，用户提交「偏难/酸痛/睡眠不足」后，`diffWeekPlans` 差值为空，界面会说「和按原计划顺延一样，没有额外调整」，打击反馈意愿；此外高完成度+轻松与睡眠 `<6h` 同选会产生前后矛盾的 `adjustmentNote`。

### PM-R7 · 营养建议缺失体重不回退 `profile.weightKg`，无目标静默按增肌算
- **位置**：`app/src/sections/Nutrition.tsx:62-75, 162`
- **分析**：删除体重记录后营养页全白（不回退 `profile.weightKg`）；未设 `weightGoal` 静默使用 `+250 kcal` 盈余，与 `Overview.tsx:333` 提示冲突；粗算公式 `weight * 32 - 400` 对小体重减脂用户偏低（如 45kg 算出 1040 kcal）。

### PM-R8 · 旧版 `fitup:*` 迁移不清除旧 key 的串号风险 & 删号合规文案边界
- **位置**：`app/src/lib/sync.ts:138-159`；`app/src/lib/store.ts:703-708`；`app/src/lib/account.ts:124-137`
- **分析**：同一浏览器曾使用过旧版无前缀数据，A 账号迁移后，B 账号首次登录仍会读取残留 `LS_KEYS` 并上传到 B 账号。另外 `SettingsDialog` 写「删除账号与全部数据」，而实际保留 `auth.users` 邮箱待站长定期清理，宜在说明中更精准表述数据清空范围。

---

## 三、优化建议（Optimization Suggestions）

> 严格尊重 `TODO.md`「触发前不做 / 已决定不做」清单，以下聚焦高性价比产品体验提升：

1. **PM-O1 · 登录文案区分新老用户（对应 `TODO.md`）**：`Auth.tsx:296, 299` 将「欢迎回来 / 邮箱验证码登录，无需密码」改为「登录或注册 FitUp / 首次验证将自动创建账号，无需密码」，打消新客疑虑。（工作量：极低）
2. **PM-O2 · 反馈弹窗主推「复制 + 微信群」，`mailto` 降级（对应 `TODO.md`）**：`FeedbackDialog.tsx:122-135` 国内浏览器多数无本地邮件客户端，点「发送反馈」易成无效成功，建议默认主操作突出复制与进群，邮件降级为次级链接。（工作量：低）
3. **PM-O3 · 引导第 2 步信息分层（对应 `TODO.md`）**：`Onboarding.tsx:368-425` 把「专项运动 + 伤病避让」收进可展开的「更多偏好（可选）」，缩短 390px 首屏表单长度，并为老用户软迁移态增加保留历史数据的明确说明。（工作量：低–中）
4. **PM-O4 · Tab 切换骨架屏替代 Spinner（对应 `TODO.md`）**：`Home.tsx:444-450` 用轻量卡片骨架代替 `<Spinner />`，降低懒加载闪烁。（工作量：低）
5. **PM-O5 · 记组弹窗适度提示 `EXERCISE_LOG_CAP=30` 与 CSV 时间单位清晰化**：在 `WeeklyPlan.tsx` 历史逼近 30 条时温和提醒「保留最近 30 次记录，可在设置导出 CSV 归档」；`exportCsv.ts:53` 把 `次数` 表头标明 `次数/时长(秒)`。（工作量：极低）
6. **PM-O6 · 示范视频 `poster` 加载期补充角标微提示**：`ExerciseDemoButton.tsx:125` 有 `poster` 时关闭了居中的转圈，但在 8s 视频缓冲期间建议保留角落轻提示「视频缓冲中…」，避免误以为只有静态图。（工作量：极低）
