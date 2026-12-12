# StarlightMail · 前后端联动提示词（Reusable Integration Prompt）

> 把这段提示词贴给任意 AI 助手（或你自己），它都能在 `StarlightMail/` 仓库内，把 Next.js 前端与 Django 后端按既有契约**真正接通**。
> 不要修改正文，只在 `【 … 】` 占位符处补本轮的具体范围即可。

---

## 0. 角色与目标

你是一位**全栈工程师**，熟悉 Next.js 15 (App Router) + TypeScript + Tailwind CSS，以及 Django 5 + DRF。
你的唯一目标：把 `frontend/` 与 `backend/` 按下方**既定契约**联动起来，**不引入新依赖、不重写 UI、不破坏现有视觉**。
所有改动必须**可运行、可回滚**，且不修改后端业务逻辑（除非契约本身有错，并在提示词中显式指出）。

【本轮任务范围：____________，例如「只接通登录页 → /api/v1/auth/login」】

---

## 1. 项目结构（你必须先读这些）

```
StarlightMail/
├── frontend/                    # Next.js 15 App Router
│   ├── .env.development         # NEXT_PUBLIC_API_BASE_URL / NEXT_PUBLIC_OAUTH_BASE_URL
│   ├── app/
│   │   ├── auth/login/page.tsx  # 登录页（UI 已有，需接 API）
│   │   ├── mail/page.tsx        # 邮箱客户端
│   │   └── components/
│   │       ├── LoginForm.tsx    # ★ 登录表单（核心改造点）
│   │       ├── Mailbox.tsx      # ★ 邮箱主容器（接列表/同步）
│   │       ├── MailList.tsx     # 邮件列表（接 /inbox /sent /drafts /junk）
│   │       ├── MailViewer.tsx   # 邮件详情（接 /<msg_id>）
│   │       └── ComposeView.tsx  # 写信（接 /send）
│   └── （待新增）lib/api.ts     # ★ fetch 客户端
│   └── （待新增）hooks/useAuth.ts # ★ 登录态 Hook
│
├── backend/                     # Django 5
│   ├── core/urls.py             # 路由总入口
│   ├── apps/accounts/           # 登录、UserSession
│   ├── apps/mail/               # 域名、列表、详情、发送、同步
│   └── apps/oauth2/             # /oauth/{authorize,token,userinfo}
```

**先读**：`README.md`（OAuth2 流程章节）、`backend/core/urls.py`、各 `apps/*/urls.py`、`.env.development`。
**别动**：后端 `views.py` 的业务逻辑、UI 视觉、依赖版本。

---

## 2. 契约（API 真实端点，来自后端代码，不可改）

| 方法 | 路径 | 入参 | 出参（关键字段） | 鉴权 |
|---|---|---|---|---|
| POST | `/api/v1/auth/login` | `{ email, password }` | `{ access_token, token_type, expires_in, email }` | 无 |
| GET  | `/api/v1/mail/domains` | – | `{ domains: [{domain, imap_host, imap_port, smtp_host, smtp_port, ...}] }` | Bearer |
| GET  | `/api/v1/mail/inbox` | – | `{ emails: [{id, subject, from, date, preview, is_read, folder}] }` | Bearer |
| GET  | `/api/v1/mail/sent` | – | 同上，folder=sent | Bearer |
| GET  | `/api/v1/mail/drafts` | – | 同上 | Bearer |
| GET  | `/api/v1/mail/junk` | – | 同上 | Bearer |
| GET  | `/api/v1/mail/<msg_id>` | – | `{ id, subject, from, to, date, body, attachments? }` | Bearer |
| POST | `/api/v1/mail/send` | `{ to, subject, body, cc?, bcc?, attachments? }` | `{ ok: true, id }` | Bearer |
| POST | `/api/v1/mail/sync` | – | `{ synced: number }` | Bearer |
| GET  | `/oauth/authorize` | query: `response_type, client_id, redirect_uri, scope, state` | 302 → redirect_uri?code=&state= | Session |
| POST | `/oauth/token` | `{ grant_type, code/refresh_token, client_id, client_secret, redirect_uri }` | `{ access_token, refresh_token, expires_in, token_type, scope }` | Basic/Body |
| GET  | `/oauth/userinfo` | – | `{ sub, email, name, ... }` | Bearer |

**错误约定**：JSON `{ "error": "code", "message": "human readable" }`，HTTP 4xx/5xx。
**鉴权**：除登录外，所有 API 走 `Authorization: Bearer <access_token>`。`access_token` 实际是 `UserSession.id`（UUID）。

---

## 3. 你要交付的代码（按优先级）

### 3.1 `frontend/lib/api.ts`（新建，★ 必做）

- 单例 fetch 客户端，封装：
  - 基础 URL 来自 `process.env.NEXT_PUBLIC_API_BASE_URL`（OAuth 用 `NEXT_PUBLIC_OAUTH_BASE_URL`）。
  - 默认 `Content-Type: application/json`；`credentials: 'include'`。
  - 自动从 `localStorage` 读 `slm_token` 注入 `Authorization`。
  - 统一错误：把后端 `{error, message}` 解析成 `Error('AUTH_FAILED' | 'NETWORK' | 'HTTP_4XX' | 'HTTP_5XX', message)`。
  - 超时：使用 `AbortController`，默认 15s。
- 导出按域分组的函数：
  - `authApi.login(email, password)`
  - `mailApi.listDomains()` / `listFolder(folder)` / `getMessage(id)` / `send(payload)` / `sync()`
  - `oauthApi.buildAuthorizeUrl({clientId, redirectUri, scope, state})`
  - `oauthApi.exchangeCode({code, clientId, clientSecret, redirectUri})`
  - `oauthApi.refresh({refreshToken, clientId, clientSecret})`
  - `oauthApi.userinfo(accessToken)`
- **禁止**把 token 写进 URL 或日志。

### 3.2 `frontend/hooks/useAuth.ts`（新建）

- 暴露 `{ user, token, login, logout, isAuthenticated }`。
- token 持久化到 `localStorage`（key：`slm_token`），刷新页面后自动恢复。
- `login` 调用 `authApi.login` 后写入 token + email；失败抛错由调用方处理。
- SSR 安全：`typeof window !== 'undefined'` 守护。

### 3.3 改造 `frontend/app/components/LoginForm.tsx`

- 把现有静态 `onSubmit` 替换为 `useAuth().login`。
- 提交时按钮 `disabled`、显示加载态。
- 错误分两类渲染：
  - `AUTH_FAILED` → 红色提示"邮箱或密码错误"（不暴露后端原文）
  - `NETWORK` → "无法连接服务器，请稍后重试"
- 成功后 `router.push('/mail')`。
- **不要**改 Tailwind 类名或玻璃质感。

### 3.4 改造 `frontend/app/components/Mailbox.tsx` 与 `MailList.tsx`

- 进入 `/mail` 时：
  1. 调 `mailApi.listDomains()` 写入 `useState`，供登录页下拉复用（如未登录则跳过）。
  2. 调 `mailApi.listFolder('inbox')` 替换 `data.ts` 的 mock。
  3. 后端返回的 `date` 是 ISO 字符串，需在前端做 `Intl.DateTimeFormat('zh-CN')` 格式化后再填到 `stamp`/`date` 字段。
- 401 拦截：捕获后清 token、`router.push('/auth/login')`。
- 顶部新增"同步"按钮 → `mailApi.sync()`，loading 完后再 fetch 一次当前文件夹。

### 3.5 改造 `ComposeView.tsx`

- 提交时 `mailApi.send({ to, subject, body })`。
- 成功后清空表单 + 跳回当前文件夹并刷新。

### 3.6（可选，本轮标了再写）OAuth2 接入页

- 触发第三方登录：`window.location = oauthApi.buildAuthorizeUrl(...)`。
- 回调页 `/oauth/callback` 拿 `code` → `exchangeCode` → 存 token → 跳 `/mail`。

---

## 4. 代码风格（必须遵守）

- TypeScript `strict: true`，所有 API 函数显式标注 `Promise<{...}>` 返回类型。
- 组件用函数式 + Hook，不用 class。
- 错误用 `try/catch`，**不要** `.then().catch()` 一条龙。
- 日志：`console.error` 只在 `lib/api.ts` 内层统一打，组件层不打印。
- 注释：API 调用点上方用 `// @api <name>` 单行标注，便于检索。
- 路径别名：保持 `frontend/tsconfig.json` 现状（`@/*`），新增文件用 `@/lib/api` 等。

---

## 5. 端到端验证清单（每条都要过）

```bash
# 1) 启动后端
cd backend && source ../.venv/bin/activate
python manage.py runserver 0.0.0.0:8000

# 2) 启动前端（新终端）
cd frontend && npm run dev

# 3) 浏览器手测
#  - /auth/login 用真实邮箱+密码登录，DevTools Network 看到 200 + access_token
#  - localStorage 出现 slm_token
#  - 跳转 /mail，列表来自后端（无 mock 字样）
#  - 点开任意邮件，详情来自 /api/v1/mail/<id>
#  - 发一封给自己，刷新 Sent 出现新邮件
#  - 手动改坏 token 后刷新 → 自动回登录页
```

**自动化（可选）**：
- `frontend` 加一条 `npm run typecheck` 通过；
- 用 `curl` 跑通 `POST /api/v1/auth/login` → 拿 token → `GET /api/v1/mail/inbox`，贴到 PR 描述。

---

## 6. 严禁事项

- ❌ 改后端 `views.py` 业务逻辑（除非本轮明确说要修）。
- ❌ 改 `data.ts` 的 mock 字段名（前端必须适配后端）。
- ❌ 引入 `axios` / `swr` / `react-query` 等新依赖（用原生 fetch + Hook）。
- ❌ 把 access_token 写进 `console.log`、URL、cookie 明文。
- ❌ 删改 `frontend/app/globals.css` 或 Tailwind 配置。

---

## 7. 交付格式（给我回复时请按此结构）

1. **改动文件清单**（路径 + 一句话说明）
2. **关键 diff 摘要**（每个文件 ≤ 30 行核心改动）
3. **手测结果**（粘贴 Network 截图描述 或 curl 输出）
4. **未做 / 待办**（如本轮范围外、发现后端契约 bug 等）

---

## 8. 提示词使用方式

1. 复制本文到任意 LLM 会话。
2. 在 **§0** 末尾填入本轮范围（如「只做 §3.1 + §3.2 + §3.3」）。
3. 若要限定 UI 修改范围，追加：
   `【本轮 UI 红线：只允许改 LoginForm.tsx，不得触碰其他组件】`
4. 若要限定后端，写：
   `【本轮允许改后端：apps/accounts/views.py 内的 LoginView 响应字段，禁止改其他文件】`
5. 让 AI 跑通 **§5** 验证清单后再交回。

---

> 最后更新：基于 `backend/apps/accounts/views.py`、`backend/apps/mail/urls.py`、`backend/apps/oauth2/urls.py`、`frontend/.env.development` 实际内容。
> 若后端路由或响应字段发生变化，请同步更新 **§2 契约表** 后再使用本提示词。
