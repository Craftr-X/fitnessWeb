# 反馈入口主推「复制 + 微信群」，`mailto:` 降级

- **级别**：L（涉及弹层 UI 与视觉留档）。不动数据层。
- **分支**：`feat/feedback-copy-wechat`（从最新 `main` `8f88543` 切出）
- **来源**：`TODO.md`「可选下一刀」与 `docs/ai-review/01-pm-review.md` PM-O2

---

## 1. 目标

将意见反馈弹窗（`app/src/components/FeedbackDialog.tsx`）的主路径从依赖系统邮件客户端的「发送反馈（`mailto:`）」调整为强调**「复制反馈内容 + 微信群二维码直达」**，并将 `mailto:` 降级为次级文字按钮入口，避免国内浏览器用户未配置本地邮件客户端时点击无效。

---

## 2. 改动点

### 2.1 主操作与微信群默认展示（`app/src/components/FeedbackDialog.tsx`）

1. **实心主按钮改为「复制反馈内容」**：
   - 保持现有 `canSend = text.trim().length >= MIN_FEEDBACK_LENGTH`（≥ 5 字），将其作为复制主按钮的 `disabled={!canSend}` 条件，防止空表单误触只复制落款。
   - 文案与图标保持 `<Copy />` + `{copied ? '已复制' : '复制反馈内容'}`，成功提示与无 `navigator.clipboard.writeText` 时自动选中正文降级逻辑不变。
2. **微信群改为默认露出（移除 `<details>` 折叠壳）**：
   - 在表单与复制主按钮下方直接展示「FitUp 健身搭子群（内测）」微信群二维码（`alt="FitUp 微信群二维码"`，尺寸如 `h-36 w-36`）及引导文案（提示复制内容后扫码进群直接粘贴发送）。
   - 保持弹窗 `max-h-[90dvh] overflow-y-auto` 与文字不小于 `12px`，保证 `390×844` 移动端下表单、主按钮与二维码区完整可滚且无横向溢出。
3. **`mailto:` 降级为次级文字按钮**：
   - 在微信群区下方提供低调的文字按钮（`<Button type="button" variant="link" ... disabled={!canSend} onClick={handleSend}>`），文案如「没有微信？用系统邮件发送（`1443608354@qq.com`）」。
   - 点击仍调用 `window.open(feedbackMailto(text, contact, host), '_blank')` 带入表单正文与联系方式，并给出 toast 提示。

### 2.2 测试与视觉留档

1. **更新组件单测（`app/src/test/feedbackDialog.test.tsx`）**：
   - 适配「复制反馈内容」为主按钮并承接 ≥ 5 字（含纯空格拦截）禁用/启用断言；
   - 断言打开弹窗时无需点开折叠区即默认展示微信群二维码；
   - 断言降级邮件入口存在、`disabled` 与 5 字校验联动，且点击后仍以带正文与联系方式的 `mailto:` URL 调用 `window.open`；
   - 保留既有 `trigger` / `open` 双模式、剪贴板降级选中正文与 `feedback` 纯函数用例。
2. **更新视觉截图留档（`docs/e2e-screenshots/2026-11-09/t3-feedback-*.png`）**：
   - 运行 `app/e2e/visual.spec.ts` 生成 `390` / `1440` × `深色` / `浅色` 4 张 `t3-feedback` 截图并核对；
   - 按 `AGENTS.md` §5 还原其余无关 PNG 截图（`t4-settings` / `t5-csv` 等若无实质内容变动或只留 `t3-feedback-*`）。

---

## 3. 边界（明确不做）

- 不修改 `app/src/lib/feedback.ts` 纯函数、字数限制（`500` / `60` / `5`）与邮箱常量。
- 不修改 `FeedbackDialog` 的 `trigger` / `open` / `onOpenChange` 外部 Props 接口；不改动 `Auth.tsx`、`Home.tsx` 及每周训练反馈 `sections/Feedback.tsx`。
- 不新增后端接口、不新增依赖、不新增 `localStorage` key、不修改数据层（`store.ts`、`sync.ts`、`schema.sql`、RLS）。

---

## 4. 验收标准与验证步骤

### 4.1 验收标准

1. 打开「意见反馈」弹窗时，「复制反馈内容」为默认实心主按钮，微信群二维码默认可见，无需折叠展开。
2. 输入不足 5 字（含纯空格）时，复制主按钮与邮件降级按钮均禁用；第 5 个有效字符后两者均启用。
3. 点击「复制反馈内容」写入 `buildFeedbackBody` 到剪贴板并切换「已复制」；剪贴板不可用时自动选中正文并警告提示。
4. 点击邮件降级按钮仍以编码后的正文与联系方式调用 `window.open('mailto:...', '_blank')`。
5. `390×844` 与 `1440×900` 深浅色下弹窗无横向溢出、元素完整可访问、字号不小于 `12px`。

### 4.2 验证步骤（按 L 级流程）

1. **红灯测试先行（`test:` 提交排在 `feat:` 之前）**：先更新 `feedbackDialog.test.tsx` 提交红灯测试并确认按预期失败。
2. **实现与视觉留档**：修改 `FeedbackDialog.tsx`（`feat:`），运行 `visual.spec.ts` 更新 `t3-feedback-*.png` 4 张留档并还原其余无关截图（`docs:`）。
3. **本地快检（`app/` 目录）**：`npm run lint`、`npm run test:types`、`npm run test`、`npm run build`、`npm run test:e2e`。
4. **独立测试代理（L 级）**：独立代理补充边界测试（如需要）、执行关键分支变异验证、全量跑单测与 Playwright（`@smoke` / `@offline` / `visual.spec.ts`）。
5. **独立审阅代理（L 级）**：未参与实现的高档审阅代理只读本方案与 `git diff main...feat/feedback-copy-wechat`，按 `AGENTS.md` §3 双轴审阅，P0/P1 清零后提 PR 跑 CI，由用户合并。
