# StarlightMail × new-api OAuth 集成指南

本指南说明如何将 [new-api](https://github.com/Calcium-Ion/new-api) 配置为使用 StarlightMail 作为自定义 OAuth2 提供者，实现「用 StarlightMail 账号登录 new-api」。

---

## 架构概览

```
用户 → new-api 登录页 → 点击 [StarlightMail 登录]
  → 跳转 StarlightMail /oauth/consent?client_id=xxx&redirect_uri=xxx
  → 用户在 StarlightMail 授权（未登录则先跳转登录）
  → 回调 new-api 指定的 redirect_uri
  → new-api 后端用 code 向 /oauth/token 换 access_token
  → new-api 后端用 access_token 向 /oauth/userinfo 获取用户信息
  → 完成登录
```

### 端点说明

| 端点 | 方法 | 调用者 | 说明 |
|------|------|--------|------|
| `/oauth/consent` | GET | 浏览器 | 前端授权确认页面 |
| `/oauth/authorize` | GET/POST | 前端/浏览器 | 获取授权信息 / 提交授权决策 |
| `/oauth/token` | POST | 第三方后端 | 交换 code → token |
| `/oauth/userinfo` | GET | 第三方后端 | 获取用户信息（需 Bearer Token） |
| `/api/v1/oauth/authorized` | GET | 前端 | 用户已授权的应用列表 |

---

## 步骤一：在 StarlightMail 创建 OAuth 应用

1. 访问 StarlightMail **管理员后台** → **OAuth 应用管理**
2. 创建新应用，填写信息：
   - **名称**：`new-api`（或你喜欢的任意名）
   - **描述**：`AI API 管理平台`
   - **Redirect URI**：`https://your-newapi-domain/api/oauth/starlightmail`
   - **Scopes**：勾选 `profile` 和 `email`
3. 点击创建，记录下 **Client ID** 和 **Client Secret**

> **注意**：OAuth 应用的创建和管理仅限管理员后台，普通用户无法创建 OAuth 应用。

---

## 步骤二：在 new-api 后台配置自定义 OAuth

进入 new-api 管理后台 → **系统设置** → **自定义 OAuth**，点击 **添加**。

填写以下配置：

| 字段 | 值 | 说明 |
|------|-----|------|
| 名称 | `StarlightMail` | 显示在登录按钮上的文字 |
| 标识 (Slug) | `starlightmail` | 唯一标识符，new-api 用此生成回调路径 |
| 图标 | （可选） | 登录按钮图标 URL |
| 启用 | ✅ | |
| Client ID | `（步骤一获得的 Client ID）` | |
| Client Secret | `（步骤一获得的 Client Secret）` | |
| Authorization Endpoint | `https://your-starlightmail-domain/oauth/authorize` | StarlightMail 授权端点 |
| Token Endpoint | `https://your-starlightmail-domain/oauth/token` | StarlightMail 令牌端点 |
| User Info Endpoint | `https://your-starlightmail-domain/oauth/userinfo` | StarlightMail 用户信息端点 |
| Scopes | `profile email` | 请求的权限范围 |
| User ID Field | `sub` | 用户唯一标识字段 |
| Username Field | `name` | 用户名字段 |
| Display Name Field | `name` | 显示名称字段 |
| Email Field | `email` | 邮箱字段 |
| Auth Style | `1 (In Params)` | client_id/secret 通过 URL 参数传递 |

> **注意**：new-api 的 `/api/oauth/starlightmail` 回调路径是根据 Slug 字段自动生成的。
> 此路径必须与 StarlightMail OAuth 应用中的 Redirect URI 完全匹配。

---

## 步骤三：验证登录流程

1. 访问 new-api 登录页面
2. 应该能看到 **StarlightMail** 登录按钮
3. 点击后跳转到 StarlightMail 授权页面 (`/oauth/consent`)
4. 若用户未登录，先跳转 StarlightMail 登录页，登录后返回授权页面
5. 点击「允许」后自动返回 new-api
6. new-api 自动创建关联账号，登录成功

---

## 授权流程详解

### 1. 用户发起授权

用户在 new-api 点击 StarlightMail 登录按钮后，跳转到：

```
GET /oauth/consent?client_id=xxx&redirect_uri=https://new-api/api/oauth/starlightmail&scope=profile+email&state=xxx
```

### 2. 前端获取授权信息

前端调用 `/oauth/authorize` 获取授权确认页需要的信息：

```
GET /oauth/authorize?client_id=xxx&redirect_uri=https://new-api/api/oauth/starlightmail&scope=profile+email&state=xxx&response_type=code

Response:
{
  "client_id": "xxx",
  "client_name": "new-api",
  "scopes": ["profile", "email"],
  "redirect_uri": "https://new-api/api/oauth/starlightmail",
  "state": "xxx"
}
```

### 3. 用户确认授权

用户点击「同意」后，前端提交授权决策：

```
POST /oauth/authorize
Content-Type: application/json

{
  "client_id": "xxx",
  "redirect_uri": "https://new-api/api/oauth/starlightmail",
  "scope": "profile email",
  "state": "xxx",
  "approved": true
}

Response:
{
  "redirect_url": "https://new-api/api/oauth/starlightmail?code=xxx&state=xxx"
}
```

### 4. 第三方后端交换 Token

new-api 后端收到 code 后，向 `/oauth/token` 交换 access_token：

```
POST /oauth/token
Content-Type: application/json

{
  "grant_type": "authorization_code",
  "code": "xxx",
  "client_id": "xxx",
  "client_secret": "xxx",
  "redirect_uri": "https://new-api/api/oauth/starlightmail"
}

Response:
{
  "access_token": "xxx",
  "token_type": "Bearer",
  "expires_in": 3600,
  "refresh_token": "xxx",
  "scope": "profile email"
}
```

### 5. 第三方后端获取用户信息

```
GET /oauth/userinfo
Authorization: Bearer xxx

Response:
{
  "sub": "1",
  "name": "用户名",
  "email": "user@example.com",
  "scope": "profile email"
}
```

---

## 事后管理

### 在 StarlightMail 管理 OAuth 应用

- 管理员后台：`https://your-starlightmail-domain/admin`
  - 查看/创建/编辑/删除 OAuth 应用
  - 刷新应用密钥

### 用户撤销授权

- 凭证台：`https://your-starlightmail-domain/oauth`
  - 查看已授权的第三方应用列表
  - 撤销不需要的授权

### 后续添加更多应用

1. 在 StarlightMail 管理员后台创建新的 OAuth 应用
2. 填写新应用的回调地址 (Redirect URI)
3. 在目标应用的后台配置 StarlightMail 作为 OAuth 提供者
4. 每个应用都有独立的 Client ID / Secret，互不影响

---

## 端点参考

| 端点 | 方法 | 调用者 | 说明 |
|------|------|--------|------|
| `/oauth/consent` | GET | 浏览器 | 授权确认页面（前端） |
| `/oauth/authorize` | GET | 前端 | 获取授权信息 |
| `/oauth/authorize` | POST | 前端 | 提交授权决策 |
| `/oauth/token` | POST | 第三方后端 | 交换 token |
| `/oauth/userinfo` | GET | 第三方后端 | 获取用户信息 |
| `/api/v1/oauth/authorized` | GET | 前端 | 已授权应用列表 |
| `/api/v1/oauth/authorized/<id>/revoke` | POST | 前端 | 撤销授权 |

---

## 故障排除

| 问题 | 解决方案 |
|------|---------|
| 登录按钮不出现 | 检查 new-api 自定义 OAuth 的「启用」开关是否打开 |
| 跳转 StarlightMail 后报错 | 检查 Client ID 和 Redirect URI 是否正确 |
| 授权后回调报错 | 确认 Redirect URI 与 new-api 生成的回调路径一致 |
| 用户信息获取失败 | 检查 User Info Endpoint 是否正确，Bearer Token 是否有效 |
| 前端获取授权信息失败 | 检查 client_id 是否正确，应用是否已激活 |
