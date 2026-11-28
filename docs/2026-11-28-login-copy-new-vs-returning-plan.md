# 方案：登录文案区分新老用户（勿对全新用户写「欢迎回来」）

> 日期：2026-11-28 · 分支：`feat/login-copy-new-vs-returning` · 来源：TODO「可选下一刀」第 1 项

## 1. 目标

登录页邮箱步骤标题现写死「欢迎回来」（`Auth.tsx:296`），而 OTP 登录 `shouldCreateUser: true`，全新用户首次到访也会看到「欢迎回来」，文案错位。本任务让标题按本机证据区分新老用户，并对新用户补充「无需注册」的安抚信息。

## 2. 关键事实（已实证）

- `App.tsx:24`：无登录态必进 Auth 页，不存在免登录使用，因此全新用户本机**必然**没有任何 FitUp 数据。
- 邮箱步骤在发送 OTP 前无法从服务端判断邮箱是否已注册（无公开 API，且不应泄露账号存在性）——只能用**本机只读证据**。
- 本机可用证据（登录前 userId 未知，per-user 缓存 `fitup:u:<id>` 不可查）：
  - Supabase-js 自己写的 session 存储（`sb-` 前缀 key，`createClient` 未自定义 storageKey，用默认）：本机曾登录且未显式登出就存在；`signOut()`（`useAuth.ts:74`）会清除它。
  - 旧版迁移 key `LS_KEYS`（`store.ts:7`，`fitup:profile` 等 6 个）：账号体系上线前的老用户痕迹。
- 硬约束：**不新增 localStorage key**——本方案只读现有 key，不写任何新 key。

## 3. 改动点

1. **新增 `src/lib/authHistory.ts`**（约 20 行）：
   - `export function hasLocalAuthHistory(): boolean` —— 依次检查：① 任一 `sb-` 前缀 key 存在；② 任一 `LS_KEYS` 旧版 key 存在。命中任一 → `true`。
   - localStorage 访问全部 try/catch（隐私模式/禁用存储），异常一律返回 `false`（退化为新用户文案，无害）。
2. **`Auth.tsx` 邮箱步骤标题**（约 4 行）：
   - `hasLocalAuthHistory()` 为 `true` → 「欢迎回来」（副标题维持「邮箱验证码登录，无需密码」）。
   - 为 `false` → 「欢迎来到 FitUp」，副标题「邮箱验证码登录，新邮箱将自动创建账号，无需注册」。
   - 组件挂载时读取一次（`useState` 惰性初始化），避免渲染期间反复访问 storage。
3. OTP 步骤标题「输入验证码」对两种用户都正确，不动；其余 UI、逻辑、流程零改动。

## 4. 边界（明确不做）

- **不做**服务端新老判定、不做登录后 toast/文案区分（OTP 验证后的体验由 Onboarding「欢迎来到 FitUp」已覆盖）。
- **不做**显式登出后的「欢迎回来」保底：登出已清 `sb-` token，回头客看到新用户文案属可接受语义（本机视角确实是新的开始）；最常见的回头场景（会话过期、直接回访，未登出）仍命中「欢迎回来」。
- **不做**多设备召回：老用户换新设备看到新用户文案，可接受且副标题对其也不构成误导（「新邮箱将自动创建账号」对已注册邮箱为假但无害——该邮箱本就无需注册）。
- 不新增任何 localStorage / sessionStorage key；不改 `fitupLocalKeys()` 删除权。

## 5. 验证步骤

1. **单测**（测试 agent 先行红灯）：
   - `authHistory` 纯逻辑：空 storage → false；`sb-xxx` key 存在 → true；旧版 `fitup:profile` 存在 → true；localStorage 抛异常 → false。
   - 组件级（参考 `turnstile.test.tsx` 渲染 Auth 的既有模式）：storage 空渲染出「欢迎来到 FitUp」；预置 `sb-` key 渲染出「欢迎回来」；两状态副标题各匹配。
2. **全量门禁**：`npm run lint`（0 error）、`test`、`build`、`test:e2e`（`@smoke` ×3）。
3. **视觉留档**：文案属可见改动，Auth 页固定深色单色系，截图 4 张存 `docs/e2e-screenshots/`：新用户态 390/1440、回头客态 390/1440（e2e 用 `addInitScript` 预置 localStorage 区分两态）。
4. **README 口径**：单测数变化 → 同步 badge、技术栈表、常用命令、更新日志四处。

## 6. commit 划分（多角色流水线分开提交）

- `docs: 登录文案区分新老用户方案定稿`
- `test: 登录新老文案判定红灯测试`
- `feat: 登录页按本机证据区分新老用户文案`
- `docs: README 口径同步`（测试数落定后）

## 7. 验收标准

- [ ] 全新浏览器（无任何 FitUp/sb- key）登录页显示「欢迎来到 FitUp」+ 自动建号副标题
- [ ] 本机有 `sb-` key 或旧版 key 时显示「欢迎回来」
- [ ] 硬门禁全绿（lint/test/build/e2e @smoke ×3）
- [ ] 截图 4 张齐全留档；README 四处口径一致
- [ ] 零新增 localStorage key（代码 grep 断言 + `fitupLocalKeys()` 未动）
