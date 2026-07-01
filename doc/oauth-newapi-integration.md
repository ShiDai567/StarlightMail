# StarlightMail × new-api OAuth 集成指南

本指南说明如何将 [new-api](https://github.com/Calcium-Ion/new-api) 配置为使用 StarlightMail 作为自定义 OAuth2 提供者，实现「用 StarlightMail 账号登录 new-api」。

---

## 架构概览

```
用户 → new-api 登录页 → 点击 [StarlightMail 登录]
  → 跳转 StarlightMail /oauth/authorize
  → 用户在 StarlightMail 授权
  → 回调 new-api /api/oauth/starlightmail
  → new-api 后端用 code 换 access_token
  → 拿到用户信息，完成登录
```

---

## 步骤一：在 StarlightMail 创建 OAuth 应用

1. 访问 `https://your-starlightmail-domain/oauth/new`
2. 填写应用信息：
   - **名称**：`new-api`（或你喜欢的任意名）
   - **描述**：`AI API 管理平台`
   - **Redirect URI**：`https://your-newapi-domain/api/oauth/starlightmail`
   - **Scopes**：勾选 `profile` 和 `email`
3. 点击创建，记录下 **Client ID** 和 **Client Secret**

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
| User Info Endpoint | `https://your-starlightmail-domain/oauth/userinfo` | StarlightMail 用户信息端点（标准 OAuth2 userinfo） |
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
3. 点击后跳转到 StarlightMail 授权页面
4. 点击「允许」后自动返回 new-api
5. new-api 自动创建关联账号，登录成功

---

## 事后管理

### 在 StarlightMail 管理 OAuth 应用

- 应用列表：`https://your-starlightmail-domain/oauth`
- Admin 后台查看全局 OAuth 应用：`https://your-starlightmail-domain/admin`

### 后续添加更多应用

如果将来需要让更多应用接入 StarlightMail 登录（例如 other-app）：

1. 在 StarlightMail `/oauth/new` 创建新的 OAuth 应用，Redirect URI 填写新应用的回调地址
2. 在新应用中配置 StarlightMail 作为 OAuth 提供者
3. 每个应用都有独立的 Client ID / Secret，互不影响

### 撤销访问

在 StarlightMail `/oauth` 页面可以查看并撤销已授权的第三方应用。

---

## 端点参考

| 端点 | URL | 说明 |
|------|-----|------|
| Authorization | `/oauth/authorize` | GET，授权入口 |
| Token | `/oauth/token` | POST，交换 code 换 token |
| User Info | `/oauth/userinfo` | GET，获取当前用户信息（需 Bearer Token）|

### Authorization 请求参数

```
GET /oauth/authorize?
  response_type=code&
  client_id=<CLIENT_ID>&
  redirect_uri=<REDIRECT_URI>&
  scope=profile+email&
  state=<RANDOM_STATE>
```

### Token 请求参数

```
POST /oauth/token
Content-Type: application/json

{
  "grant_type": "authorization_code",
  "code": "<AUTH_CODE>",
  "client_id": "<CLIENT_ID>",
  "client_secret": "<CLIENT_SECRET>",
  "redirect_uri": "<REDIRECT_URI>"
}
```

### User Info 响应（`/oauth/userinfo`）

```json
{
  "sub": "1",
  "name": "用户名",
  "email": "user@example.com"
}
```

---

## 故障排除

| 问题 | 解决方案 |
|------|---------|
| 登录按钮不出现 | 检查 new-api 自定义 OAuth 的「启用」开关是否打开 |
| 跳转 StarlightMail 后报错 | 检查 Client ID 和 Redirect URI 是否正确 |
| 授权后回调报错 | 确认 Redirect URI 与 new-api 生成的回调路径一致 |
| 用户信息获取失败 | 检查 User Info Endpoint 是否正确，Bearer Token 是否有效 |
