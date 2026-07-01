# StarlightMail Django 后端接口测试用例文档

<!--
  本文件由 StarlightMail 团队维护。
  覆盖模块：accounts / mail / admin / oauth2 / 应用管理
  更新周期：每次 API 变更后必须同步更新
  
  ⚠️ 重要规则：每次后端功能修改/添加/删除，都必须同步更新对应的测试用例！
-->

---

## 目录

1. [accounts 模块](#1-accounts-模块)
2. [mail 模块](#2-mail-模块)
3. [admin 模块（后台管理）](#3-admin-模块后台管理)
4. [OAuth2 核心协议端点](#4-oauth2-核心协议端点)
5. [OAuth2 用户应用管理端点](#5-oauth2-用户应用管理端点)
6. [通用安全测试矩阵](#6-通用安全测试矩阵)
7. [性能与并发测试建议](#7-性能与并发测试建议)
8. [测试文件清单与维护规则](#8-测试文件清单与维护规则)

---

## 维护规则

> **每次后端功能修改/添加/删除，都必须：**
> 1. 更新对应模块的测试文件（增/删/改测试用例）
> 2. 更新本文档对应章节的测试用例表格
> 3. 运行 `pytest apps/ -v --tb=short` 确保全部通过
> 4. 在 commit message 中注明 `[test]` 标签

---

## 1. accounts 模块

### 1.1 POST /api/v1/auth/login —— 用户登录

#### 1.1.1 正常请求测试

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| ACC-001-01 | 使用正确的 email 和 password 请求，邮箱格式为 `user@els.edu.rs` | 返回 `200`，包含 `access_token`、`token_type`、`expires_in`、`email` |
| ACC-001-02 | 首次登录：该邮箱从未登录过 | 触发 IMAP 全量同步，返回 `access_token`，数据库生成 `User` 和 `UserSession` |
| ACC-001-03 | 重复登录：同一邮箱再次登录 | 返回新的 `access_token`，旧的 `UserSession` 仍然有效（或按业务策略处理） |
| ACC-001-04 | 邮箱地址包含大小写混合（如 `User@ELS.edu.rs`） | `User.objects.get_or_create` 正常匹配，返回 `200` |

#### 1.1.2 参数校验测试

| 编号 | 场景 | 请求体 | 期望结果 |
|:---:|------|--------|---------|
| ACC-002-01 | 请求体为 JSON 但缺少 `email` 字段 | `{"password":"xxx"}` | 返回 `400`，`error: missing_fields` |
| ACC-002-02 | 请求体为 JSON 但缺少 `password` 字段 | `{"email":"a@b.c"}` | 返回 `400`，`error: missing_fields` |
| ACC-002-03 | `email` 为空字符串 | `{"email":"","password":"x"}` | 返回 `400`，`error: missing_fields` |
| ACC-002-04 | `password` 为空字符串 | `{"email":"a@b.c","password":""}` | 返回 `400`，`error: missing_fields` |
| ACC-002-05 | `email` 不包含 `@` 符号 | `{"email":"invalid","password":"x"}` | 返回 `400`，`error: invalid_email` |
| ACC-002-06 | `email` 包含多个 `@` 符号 | `{"email":"a@@b.c","password":"x"}` | 视 IMAP 验证结果处理，若通过则返回 `200`，否则返回 `401` |
| ACC-002-07 | 请求体非合法 JSON | 纯文本或 malformed JSON | 返回 `400`，`error: invalid_json` |
| ACC-002-08 | 请求体为 XML 格式 | `<?xml …>` | 返回 `400`，`error: invalid_json` |
| ACC-002-09 | `email` 字段类型为数字 | `{"email":123,"password":"x"}` | `.strip()` 可能抛出 `AttributeError`，需容错处理 |
| ACC-002-10 | `password` 字段类型为数字 | `{"email":"a@b.c","password":123}` | IMAP 验证阶段可能失败，返回 `401` |
| ACC-002-11 | `email` 长度超边界值 | 超长邮箱（>254字符） | 视 IMAP 服务器处理能力，通常 `401` |
| ACC-002-12 | `password` 为 Unicode 控制字符 | `password: "\u0000\u0001"` | 需确保能正确编码传递至 IMAP |
| ACC-002-13 | `email` 前后带有空白字符 | `{"email":"  a@b.c  ","password":"x"}` | `.strip()` 后正常验证 |

#### 1.1.3 IMAP 验证失败场景

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| ACC-003-01 | 邮箱密码错误 | 返回 `401`，`error: authentication_failed` |
| ACC-003-02 | 域名未在 `config.yaml` 的 `mail_domains` 中配置 | `get_mail_config` 抛出 `ValueError`，返回 `401`，异常信息中包含 `Domain … is not supported` |
| ACC-003-03 | IMAP 服务器无响应或网络不通 | `IMAPConnectionPool.get_connection` 抛出异常，返回 `401` |
| ACC-003-04 | IMAP 服务器临时 503 不可用 | 返回 `401`，错误信息包含 IMAP 底层异常 |
| ACC-003-05 | IMAP 服务器 SSL/TLS 握手失败 | 返回 `401` |

#### 1.1.4 认证 / 安全测试

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| ACC-004-01 | 使用 SQL 注入Payload作为密码 | `cursor.execute` 不直接存在，IMAP 层返回认证失败 `401` |
| ACC-004-02 | 使用 XSS Payload 作为 email | 返回 `400` 或 `401`，不触发脚本执行 |
| ACC-004-03 | 暴力破解限速测试 | 连续错误登录 10 次，检查是否存在速率限制或账户锁定机制 |
| ACC-004-04 | 使用已废弃会话 Token 访问其他接口 | 其他接口返回 `401 unauthorized` |
| ACC-004-05 | 并发登录测试 | 同时发起 50 次登录请求，检查数据库连接池和 IMAP 连接池状态 |

---

## 2. mail 模块

> 通用前置条件：**所有 mail 接口均需要 `Authorization: Bearer <token>` 请求头，`<token>` 为有效的 `UserSession.id`**。

### 2.1 GET /api/v1/mail/domains —— 域名列表

#### 2.1.1 正常与参数测试

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| MIL-001-01 | 未携带认证头直接请求 | 返回 `401`（实际代码不校验认证，应返回 `200`）— **注意：需确认业务需求是否需要认证** |
| MIL-001-02 | 正常请求，携带有效 Bearer Token | 返回 `200`，`domains` 数组与 `settings.MAIL_DOMAINS` 一致 |
| MIL-001-03 | `MAIL_DOMAINS` 配置项为空列表 | 返回 `200`，`domains` 为空数组 |
| MIL-001-04 | 该接口使用多种 HTTP 方法 | GET 返回 `200`；POST/PUT/DELETE 返回 `405 Method Not Allowed` |

### 2.2 GET /api/v1/mail/inbox —— 收件箱邮件列表

#### 2.2.1 正常请求测试

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| INB-001-01 | 首次访问：无 `UserMailAccount` 记录 | `list_mails` 触发 `sync_all(full=True)`，同步完成后返回邮件列表 |
| INB-001-02 | 非首次访问：已有同步记录 | 触发 `sync_all(full=False)` 增量同步，返回数据库中 INBOX 邮件 |
| INB-001-03 | 分页：第 1 页，page_size=10 | 返回 10 条邮件，按日期倒序 |
| INB-001-04 | 分页：第 2 页，page_size=10 | 返回第 11-20 条邮件 |
| INB-001-05 | 分页：page 超出总页数 | 返回空数组 `[]` |
| INB-001-06 | 邮箱为空，无任何邮件 | 返回 `[]` |

#### 2.2.2 参数校验测试

| 编号 | 场景 | 参数 | 期望结果 |
|:---:|------|------|---------|
| INB-002-01 | `page` 为负数 | `page=-1` | `int()` 转换正常，`start` 为负数，Django ORM 返回 QuerySet（需验证行为） |
| INB-002-02 | `page` 为零 | `page=0` | `start` 为 `0`，返回第 1 页 |
| INB-002-03 | `page` 为小数字符串 | `page=1.5` | `int()` 转换成功，等价于 `page=1` |
| INB-002-04 | `page` 为非数字字符串 | `page=abc` | `ValueError`，返回 `500`（待优化为 `400`） |
| INB-002-05 | `page_size` 为 0 | `page_size=0` | `end=0`，返回空数组 |
| INB-002-06 | `page_size` 超大值 | `page_size=99999` | 性能风险，可能超时 |
| INB-002-07 | `page` 和 `page_size` 同时缺失 | 无参数 | 默认 `page=1, page_size=20` |

#### 2.2.3 认证与异常测试

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| INB-003-01 | 缺失 `Authorization` 头 | 返回 `401`，`error: unauthorized` |
| INB-003-02 | `Authorization` 头格式错误（无 `Bearer ` 前缀） | 返回 `401` |
| INB-003-03 | Token 不存在（UUID 随机生成） | `UserSession.DoesNotExist`，返回 `401` |
| INB-003-04 | Token 对应会话已过期 | `session.is_expired=True`，返回 `401`，且会话被删除 |
| INB-003-05 | IMAP 同步过程中抛出异常 | 返回 `500`，`error: imap_error` |
| INB-003-06 | 并发访问：同一用户同时发起 10 个 inbox 请求 | IMAP 连接池应正常工作，无死锁 |

### 2.3 GET /api/v1/mail/<msg_id> —— 单封邮件详情

#### 2.3.1 正常请求测试

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| DTL-001-01 | 请求存在的邮件 ID | 返回 `200`，包含完整字段：`id, subject, from, to, date, body, is_read` |
| DTL-001-02 | 邮件 `date` 为 None | 使用 `timezone.now()` 替代，返回正常 JSON |
| DTL-001-03 | 邮件 `body_html` 和 `body_text` 均为空 | `body` 字段返回 `""` |

#### 2.3.2 参数校验与异常测试

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| DTL-002-01 | `msg_id` 格式不合法（非 UUID） | `SyncedMail.objects.filter` 查无结果，返回 `404` |
| DTL-002-02 | `msg_id` 存在但归属其他用户 | 返回 `404`（虽然代码中未显式过滤 `user_account__user`） |
| DTL-002-03 | `msg_id` 对应的邮件 `is_deleted=True` | 返回 `404`（假设软删除过滤生效） |
| DTL-002-04 | 用户 `UserMailAccount` 不存在 | 返回 `404`，`error: account_not_found` |
| DTL-002-05 | 无认证头 | 返回 `401` |
| DTL-002-06 | 数据库连接断开 | 返回 `500`，`error: server_error` |

### 2.4 GET /api/v1/mail/sent —— 已发送邮件列表

#### 2.4.1 正常与异常测试

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| SNT-001-01 | 正常请求，Sent 文件夹探测成功 | 返回 `200`，邮件列表 |
| SNT-001-02 | IMAP Sent 文件夹探测失败（如服务器不支持标准命名） | 回退到 `"Sent"`，可能返回空列表或 IMAP 错误 |
| SNT-001-03 | 分页参数边界测试 | 同 INB-002 系列 |
| SNT-001-04 | 未认证 | 返回 `401` |
| SNT-001-05 | IMAP 连接异常 | 返回 `500`，`error: imap_error` |

### 2.5 POST /api/v1/mail/send —— 发送邮件

#### 2.5.1 正常请求测试

| 编号 | 场景 | 请求体 | 期望结果 |
|:---:|------|--------|---------|
| SND-001-01 | 发送一封简单的纯文本邮件 | `{"to":"a@b.c","subject":"Test","body":"Hello"}` | 返回 `200`，`message: mail sent`，含 `message_id`、`to`、`subject` |
| SND-001-02 | `to` 地址包含多个收件人（以逗号分隔或列表形式） | 测试 `to_emails=[to]` 的分割逻辑 | 若传入逗号分隔字符串，SMTP 层可能报错 |
| SND-001-03 | 发送 HTML 邮件 | `body` 包含 `<html>…</html>` | MIMEText 类型为 `"html"`，发送成功 |
| SND-001-04 | 发送后本地 SyncedMail 写入成功 | — | 数据库多一条 `Sent` 文件夹记录 |

#### 2.5.2 参数校验测试

| 编号 | 场景 | 请求体 | 期望结果 |
|:---:|------|--------|---------|
| SND-002-01 | 缺少 `to` 字段 | `{"subject":"s","body":"b"}` | 返回 `400`，`error: missing_fields` |
| SND-002-02 | 缺少 `subject` | `{"to":"a@b.c","body":"b"}` | 返回 `400` |
| SND-002-03 | 缺少 `body` | `{"to":"a@b.c","subject":"s"}` | 返回 `400` |
| SND-002-04 | `to` 不是有效邮箱格式 | `{"to":"not-an-email","subject":"s","body":"b"}` | SMTP 层可能返回 `500 smtp_error` |
| SND-002-05 | `to` 为空字符串 | `{"to":"","subject":"s","body":"b"}` | 返回 `400` |
| SND-002-06 | 字段类型错误：`to` 为数字 | `{"to":123,…}` | `.strip()` 抛 `AttributeError`，需测试错误处理 |
| SND-002-07 | 字段类型错误：`body` 为字典 | `{"body":{}}` | `.strip()` 抛 `AttributeError` |
| SND-002-08 | 请求体非 JSON | 纯文本 | 返回 `400`，`error: invalid_json` |
| SND-002-09 | 超大 Body（>10MB） | 超长字符串 | SMTP 服务器可能拒绝，返回 `500` |

#### 2.5.3 SMTP 异常测试

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| SND-003-01 | SMTP 服务器拒绝发送（如发件人域名被黑名单） | 返回 `500`，`error: smtp_error` |
| SND-003-02 | SMTP 服务器临时不可用 | 返回 `500` |
| SND-003-03 | SMTP 认证失败（密码被修改） | 返回 `500` |

### 2.6 POST /api/v1/mail/sync —— 邮件同步

#### 2.6.1 正常与异常测试

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| SYN-001-01 | 首次同步（无 `UserMailAccount`） | 返回 `200`，`sync_type: full`，`synced_count` 为实际同步数 |
| SYN-001-02 | 非首次同步 | 返回 `200`，`sync_type: incremental`，同步新增邮件数 |
| SYN-001-03 | 同步过程中断网 | 返回 `500`，`error: sync_error` |
| SYN-001-04 | 未认证 | 返回 `401` |
| SYN-001-05 | 并发同步请求 | 第二个请求应等待第一个完成（或冲突处理） |

---

## 3. admin 模块（后台管理）

> 所有 admin 接口均需要 `Authorization: Bearer <admin_session_id>` 请求头。管理员认证体系与邮箱用户完全独立。

### 3.1 POST /api/v1/admin/login —— 管理员登录

| 编号 | 场景 | 期望结果 | 测试文件 |
|:---:|------|---------|---------|
| ADM-LOG-001-01 | 正确用户名密码 | 返回 `200`，含 `access_token`、`username`、`nickname` | `test_views.py::TestAdminLoginView` |
| ADM-LOG-001-02 | 密码错误 | 返回 `401`，`error: authentication_failed` | `test_views.py::TestAdminLoginView` |
| ADM-LOG-001-03 | 用户名不存在 | 返回 `401` | `test_views.py::TestAdminLoginView` |
| ADM-LOG-001-04 | 已禁用的管理员 | 返回 `403`，`error: account_disabled` | `test_views.py::TestAdminLoginView` |
| ADM-LOG-001-05 | 缺少必填字段 | 返回 `400`，`error: missing_fields` | `test_views.py::TestAdminLoginView` |
| ADM-LOG-001-06 | 请求体非 JSON | 返回 `400`，`error: invalid_json` | `test_views.py::TestAdminLoginView` |

### 3.2 POST /api/v1/admin/logout —— 管理员登出

| 编号 | 场景 | 期望结果 | 测试文件 |
|:---:|------|---------|---------|
| ADM-LO-001-01 | 有效 session 登出 | 返回 `200` | `test_views.py::TestAdminLogoutView` |
| ADM-LO-001-02 | 缺少 Token | 返回 `401` | `test_views.py::TestAdminLogoutView` |

### 3.3 GET /api/v1/admin/me —— 当前管理员信息

| 编号 | 场景 | 期望结果 | 测试文件 |
|:---:|------|---------|---------|
| ADM-ME-001-01 | 有效 session | 返回 `200`，含 `username`、`account_type=admin` | `test_views.py::TestAdminMeView` |
| ADM-ME-001-02 | 未认证 | 返回 `401` | `test_views.py::TestAdminMeView` |

### 3.4 GET /api/v1/admin/dashboard —— 系统概览统计

| 编号 | 场景 | 期望结果 | 测试文件 |
|:---:|------|---------|---------|
| ADM-DB-001-01 | 有效 session | 返回 `200`，含 `total_users`、`active_users` 等 | `test_views.py::TestAdminDashboardView` |
| ADM-DB-001-02 | 未认证 | 返回 `401` | `test_views.py::TestAdminDashboardView` |

### 3.5 GET /api/v1/admin/users —— 用户列表

| 编号 | 场景 | 期望结果 | 测试文件 |
|:---:|------|---------|---------|
| ADM-UL-001-01 | 正常请求 | 返回 `200`，含 `data` + `pagination` | `test_views.py::TestAdminUserListView` |
| ADM-UL-001-02 | 按邮箱搜索 | 正确过滤结果 | `test_views.py::TestAdminUserListView` |
| ADM-UL-001-03 | 按状态筛选 | 正确筛选 | `test_views.py::TestAdminUserListView` |
| ADM-UL-001-04 | 分页参数 | 正确分页 | `test_views.py::TestAdminUserListView` |
| ADM-UL-001-05 | 未认证 | 返回 `401` | `test_views.py::TestAdminUserListView` |

### 3.6 GET /api/v1/admin/users/<id> —— 用户详情

| 编号 | 场景 | 期望结果 | 测试文件 |
|:---:|------|---------|---------|
| ADM-UD-001-01 | 存在的用户 | 返回 `200`，完整用户信息 | `test_views.py::TestAdminUserDetailView` |
| ADM-UD-001-02 | 不存在的用户 | 返回 `404` | `test_views.py::TestAdminUserDetailView` |
| ADM-UD-001-03 | 未认证 | 返回 `401` | `test_views.py::TestAdminUserDetailView` |

### 3.7 PUT /api/v1/admin/users/<id>/update —— 更新用户信息

| 编号 | 场景 | 期望结果 | 测试文件 |
|:---:|------|---------|---------|
| ADM-UU-001-01 | 更新 status | 返回 `200`，status 已改变 | `test_views.py::TestAdminUserUpdateView` |
| ADM-UU-001-02 | 更新 is_staff | 返回 `200` | `test_views.py::TestAdminUserUpdateView` |
| ADM-UU-001-03 | 更新 is_active | 返回 `200` | `test_views.py::TestAdminUserUpdateView` |
| ADM-UU-001-04 | 更新 nickname | 返回 `200` | `test_views.py::TestAdminUserUpdateView` |
| ADM-UU-001-05 | 无效 status | 返回 `400` | `test_views.py::TestAdminUserUpdateView` |
| ADM-UU-001-06 | is_staff 非布尔值 | 返回 `400` | `test_views.py::TestAdminUserUpdateView` |
| ADM-UU-001-07 | is_active 非布尔值 | 返回 `400` | `test_views.py::TestAdminUserUpdateView` |
| ADM-UU-001-08 | nickname 超长 | 返回 `400` | `test_views.py::TestAdminUserUpdateView` |
| ADM-UU-001-09 | 用户不存在 | 返回 `404` | `test_views.py::TestAdminUserUpdateView` |
| ADM-UU-001-10 | 请求体非 JSON | 返回 `400` | `test_views.py::TestAdminUserUpdateView` |
| ADM-UU-001-11 | 未认证 | 返回 `401` | `test_views.py::TestAdminUserUpdateView` |

### 3.8 GET /api/v1/admin/oauth-apps —— OAuth2 应用列表

| 编号 | 场景 | 期望结果 | 测试文件 |
|:---:|------|---------|---------|
| ADM-OA-001-01 | 有应用数据 | 返回 `200`，含应用列表 | `test_views.py::TestAdminOAuthAppListView` |
| ADM-OA-001-02 | 无应用数据 | 返回 `200`，空数组 | `test_views.py::TestAdminOAuthAppListView` |
| ADM-OA-001-03 | 未认证 | 返回 `401` | `test_views.py::TestAdminOAuthAppListView` |

### 3.9 GET /api/v1/admin/stats —— 系统指标

| 编号 | 场景 | 期望结果 | 测试文件 |
|:---:|------|---------|---------|
| ADM-ST-001-01 | 有效请求 | 返回 `200`，含完整统计字段 | `test_views.py::TestAdminStatsView` |
| ADM-ST-001-02 | 未认证 | 返回 `401` | `test_views.py::TestAdminStatsView` |

### 3.10 管理员认证辅助测试

| 编号 | 场景 | 期望结果 | 测试文件 |
|:---:|------|---------|---------|
| ADM-AU-001-01 | 有效 Bearer Token | 解析成功 | `test_auth.py::TestResolveAdminSession` |
| ADM-AU-001-02 | 缺少头 | 返回 `None` | `test_auth.py::TestResolveAdminSession` |
| ADM-AU-001-03 | 错误前缀 | 返回 `None` | `test_auth.py::TestResolveAdminSession` |
| ADM-AU-001-04 | 无效 token | 返回 `None` | `test_auth.py::TestResolveAdminSession` |
| ADM-AU-001-05 | 已过期 session | 返回 `None` | `test_auth.py::TestResolveAdminSession` |
| ADM-AU-001-06 | 已禁用管理员 | 返回 `None` | `test_auth.py::TestResolveAdminSession` |

### 3.11 管理员同步测试（signals）

| 编号 | 场景 | 期望结果 | 测试文件 |
|:---:|------|---------|---------|
| ADM-SY-001-01 | YAML 新增管理员 | 创建成功 | `test_signals.py::TestSyncAdminUsers` |
| ADM-SY-001-02 | 已存在管理员 | 跳过 | `test_signals.py::TestSyncAdminUsers` |
| ADM-SY-001-03 | 孤儿管理员检测 | 告警 | `test_signals.py::TestSyncAdminUsers` |
| ADM-SY-001-04 | 密码变更同步 | 密码已更新 | `test_signals.py::TestSyncAdminUsers` |
| ADM-SY-001-05 | force_password=False | 不更新密码 | `test_signals.py::TestSyncAdminUsers` |
| ADM-SY-001-06 | 空配置 | 返回零值 | `test_signals.py::TestSyncAdminUsers` |
| ADM-SY-001-07 | 无效配置项 | 跳过 | `test_signals.py::TestSyncAdminUsers` |

### 3.12 AdminUser / AdminSession 模型测试

| 编号 | 场景 | 期望结果 | 测试文件 |
|:---:|------|---------|---------|
| ADM-MO-001-01 | str 表示 | 输出用户名 | `test_models.py::TestAdminUserModel` |
| ADM-MO-001-02 | 密码设置与校验 | 正确/错误密码区分 | `test_models.py::TestAdminUserModel` |
| ADM-MO-001-03 | is_authenticated | 返回 `True` | `test_models.py::TestAdminUserModel` |
| ADM-MO-001-04 | Session 过期检测 | 正确判断 | `test_models.py::TestAdminSessionModel` |
| ADM-MO-001-05 | Session touch 续期 | 过期时间延长 | `test_models.py::TestAdminSessionModel` |

---

## 4. OAuth2 核心协议端点

### 4.1 GET/POST /oauth/authorize —— 授权端点

#### 3.1.1 GET 请求测试

| 编号 | 场景 | 参数 | 期望结果 |
|:---:|------|------|---------|
| OAU-A-001-01 | 完整合法参数 | `client_id`, `redirect_uri`, `scope`, `state`, `response_type=code` | 返回 `200`，含 `client_name, scopes, redirect_uri, state` |
| OAU-A-001-02 | `response_type` 缺失（默认 `code`） | 同上，但无 `response_type` | 返回 `200`（因默认值为 `code`） |
| OAU-A-001-03 | `scope` 缺失 | 无 `scope` | 默认 `scope=profile`，返回 `200` |
| OAU-A-001-04 | `state` 缺失 | 无 `state` | 返回 `200`，`state` 为 `null` |

#### 3.1.2 GET 参数校验测试

| 编号 | 场景 | 参数 | 期望结果 |
|:---:|------|------|---------|
| OAU-A-002-01 | `response_type` 不为 `code` | `response_type=token` | 返回 `400`，`error: unsupported_response_type` |
| OAU-A-002-02 | `client_id` 缺失 | 无 `client_id` | `verify_client(None)` 抛出 `ValueError`，返回 `400` |
| OAU-A-002-03 | `client_id` 不存在 | 随机字符串 | 返回 `400`，`error: invalid_client` |
| OAU-A-002-04 | `redirect_uri` 与注册的不匹配 | 使用未注册的 URI | 返回 `400`，`error: invalid_request` |
| OAU-A-002-05 | `redirect_uri` 为空 | `redirect_uri=` | 若 `registered_uris` 不为空，返回 `400` |
| OAU-A-002-06 | 特殊字符注入 `client_id` | `client_id=<script>alert(1)</script>` | 返回 `400`，不执行脚本 |
| OAU-A-002-07 | SQL 注入尝试 | `client_id=' OR 1=1 --` | 返回 `400` |

#### 3.1.3 POST 请求测试（用户确认授权）

| 编号 | 场景 | 请求体 | 期望结果 |
|:---:|------|--------|---------|
| OAU-A-003-01 | 用户批准授权 | `approved=true`，完整参数 | 生成 `authorization_code`，返回 `200`，含 `redirect_url`（带 `code` 和 `state`） |
| OAU-A-003-02 | 用户拒绝授权 | `approved=false` | 返回 `200`，`redirect_url` 含 `error=access_denied` |
| OAU-A-003-03 | 用户未登录（无有效 Session 或 Token） | 任意 | 返回 `401`，`error: invalid_request` |
| OAU-A-003-04 | 使用伪造的 `client_id` | — | 返回 `400` |
| OAU-A-003-05 | `client_id` 存在于配置文件但不在数据库 | 配置文件中有 YAML 配置的 client | `verify_client` 先查数据库再查配置，若数据库无记录则返回 `400`（除非 YAML 配置被加载到数据库） |
| OAU-A-003-06 | 重复提交授权（同一个 code） | 使用相同的参数再次 POST | 第二次应生成新的 code（每次调用都 `make_authorization_code`） |
| OAU-A-003-07 | 请求体非 JSON | 纯文本 | 返回 `400`，`error: invalid_request` |

---

### 4.2 POST /oauth/token —— Token 交换

#### 3.2.1 authorization_code 模式测试

| 编号 | 场景 | 请求体 | 期望结果 |
|:---:|------|--------|---------|
| OAU-T-001-01 | 完整的合法请求 | `grant_type=authorization_code`, `code`, `redirect_uri`, `client_id`, `client_secret` | 返回 `200`，含 `access_token`, `token_type`, `expires_in`, `refresh_token`, `scope` |
| OAU-T-001-02 | `code` 不存在 | 随机字符串 | 返回 `400`，`error: invalid_grant` |
| OAU-T-001-03 | `code` 已使用过 | 重复使用同一 code | 第一次成功，第二次返回 `400`（因 code 已从数据库删除） |
| OAU-T-001-04 | `code` 已过期 | 等待 10 分钟后请求 | 返回 `400`，`error: invalid_grant`，描述含 `Code expired` |
| OAU-T-001-05 | `redirect_uri` 与授权时不一致 | 不同的 URI | 返回 `400`，`error: invalid_grant` |
| OAU-T-001-06 | `client_secret` 错误 | 随机字符串 | `verify_client` 抛出 `ValueError`，返回 `401`，`error: invalid_client` |
| OAU-T-001-07 | `client_id` 正确但 `client_secret` 为空 | 机密客户端未提供 secret | `verify_client` 可能通过（需看是否校验），但 `OAuth2Application.objects.get` 阶段可能查不到 |
| OAU-T-001-08 | 请求体使用 `application/x-www-form-urlencoded` | 而非 JSON | `request.POST` 兼容，正常处理 |

#### 3.2.2 refresh_token 模式测试

| 编号 | 场景 | 请求体 | 期望结果 |
|:---:|------|--------|---------|
| OAU-T-002-01 | 完整合法请求 | `grant_type=refresh_token`, `refresh_token`, `client_id`, `client_secret` | 返回 `200`，含新的 `access_token` 和 `refresh_token` |
| OAU-T-002-02 | `refresh_token` 不存在 | 随机字符串 | 返回 `400`，`error: invalid_grant` |
| OAU-T-002-03 | `refresh_token` 已撤销 | 提交已被撤销的 token | 返回 `400`，`error: invalid_grant`，描述含 `revoked` |
| OAU-T-002-04 | `refresh_token` 已过期 | 等待 `604800` 秒（7天）后请求 | 返回 `400`，`error: invalid_grant`，描述含 `expired` |
| OAU-T-002-05 | 使用旧的 `refresh_token` 再次请求 | 第一次刷新后 | 返回 `400`（因旧 token 已被删除） |
| OAU-T-002-06 | 并发刷新：同时使用同一个 refresh_token 发起两次请求 | 两个并发 POST | 一个成功，另一个应返回 `400` |

#### 3.2.3 异常模式测试

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| OAU-T-003-01 | `grant_type` 不支持 | 返回 `400`，`error: unsupported_grant_type` |
| OAU-T-003-02 | `grant_type` 缺失 | 同上 |
| OAU-T-003-03 | `client_id` 缺失 | `verify_client(None)` 抛异常，返回 `401` |
| OAU-T-003-04 | 请求体非 JSON 且非 `x-www-form-urlencoded` | 返回 `400` |

---

### 4.3 GET /oauth/userinfo —— 用户信息

#### 3.3.1 正常与认证测试

| 编号 | 场景 | 请求头 | 期望结果 |
|:---:|------|--------|---------|
| OAU-U-001-01 | 携带有效 access_token | `Authorization: Bearer <valid_token>` | 返回 `200`，包含用户基本信息（根据 `field_mapping`） |
| OAU-U-001-02 | access_token 对应 scope 为 `profile email` | — | 返回 `name`, `email` 等字段 |
| OAU-U-001-03 | 自定义 `field_mapping` | — | 返回的键名与映射一致 |

#### 3.3.2 认证失败测试

| 编号 | 场景 | 请求头 | 期望结果 |
|:---:|------|--------|---------|
| OAU-U-002-01 | 缺失 `Authorization` | 无 | 返回 `401`，`error: invalid_token` |
| OAU-U-002-02 | `Authorization` 头无 `Bearer ` 前缀 | `Basic dXNlcjpwYXNz` | 返回 `401` |
| OAU-U-002-03 | Token 不存在 | `Bearer faketoken123` | 返回 `401`，`error: invalid_token` |
| OAU-U-002-04 | Token 已过期 | 过期 token | 返回 `401`，`error: invalid_token`，描述含 `expired` |
| OAU-U-002-05 | Token 已撤销 | 被 revoke 的 token | 返回 `401`，`error: invalid_token`，描述含 `revoked` |
| OAU-U-002-06 | Token 所属用户已被删除 | User.DoesNotExist | 返回 `401`，`error: invalid_token`，描述含 `owner no longer exists` |
| OAU-U-002-07 | 空字符串 Token | `Bearer ` | 返回 `401` |

---

## 5. OAuth2 用户应用管理端点

> 所有端点均支持 `Cookie Session` 或 `Bearer Token`（`UserSession` 或 `OAuth2AccessToken`）认证。

### 5.1 GET/POST /api/v1/oauth/apps —— 列出/创建用户应用

#### 4.1.1 GET 请求

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| APP-L-001-01 | 用户拥有多个应用 | 返回 `200`，`data` 数组按 `-created_at` 排序 |
| APP-L-001-02 | 用户无应用 | 返回 `200`，`data` 为空数组 |
| APP-L-001-03 | 携带 OAuth2 AccessToken 请求 | `get_authenticated_user` 解析成功，返回 `200` |
| APP-L-001-04 | 未认证 | 返回 `401` |

#### 4.1.2 POST 请求

| 编号 | 场景 | 请求体 | 期望结果 |
|:---:|------|--------|---------|
| APP-C-001-01 | 完整合法参数 | `name, description, redirectUri, scopes` | 返回 `201`，含完整应用信息（含一次性 `clientSecret`） |
| APP-C-001-02 | 仅必填项 | `name="test", redirectUri="http://a.b/c"` | 返回 `201`，`description` 为空，`scopes` 为 `["profile"]` |
| APP-C-001-03 | `name` 为空 | `name=""` | 返回 `400`，`error: name_required` |
| APP-C-001-04 | `name` 为空白字符 | `name="   "` | `.strip()` 后为空，返回 `400` |
| APP-C-001-05 | `redirectUri` 为空 | `redirectUri=""` | 返回 `400`，`error: redirect_uri_required` |
| APP-C-001-06 | `redirectUri` 格式不合法 | `redirectUri="not-a-url"` | 无格式校验，直接存入数据库（需确认行为） |
| APP-C-001-07 | `scopes` 非数组 | `scopes="profile"` | 存入字符串而非数组（数据库 JSONField 允许） |
| APP-C-001-08 | 请求体非 JSON | 纯文本 | 返回 `400`，`error: invalid_request` |
| APP-C-001-09 | 并发创建 10 个应用 | 无并发冲突，均成功 |

### 5.2 GET/PUT/DELETE /api/v1/oauth/apps/<app_id> —— 单个应用管理

#### 4.2.1 GET 请求

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| APP-D-001-01 | 请求自己拥有的应用 | 返回 `200`，应用详情 |
| APP-D-001-02 | `app_id` 存在但不属于当前用户 | 返回 `404`，`error: not_found`（注意不返回 403） |
| APP-D-001-03 | `app_id` 为随机字符串 | 返回 `404` |
| APP-D-001-04 | `app_id` 为特殊字符 / SQL 注入 | `app_id="' OR 1=1 --"` | 返回 `404` |

#### 4.2.2 PUT 请求

| 编号 | 场景 | 请求体 | 期望结果 |
|:---:|------|--------|---------|
| APP-U-001-01 | 更新所有可写字段 | `name, description, redirectUri, scopes, isActive` | 返回 `200`，字段已更新 |
| APP-U-001-02 | 仅更新 `name` | `{"name":"new"}` | 其他字段不变 |
| APP-U-001-03 | 更新 `isActive` 为 `false` | `{"isActive":false}` | 应用和用户授权记录均更新为 `false` |
| APP-U-001-04 | 更新不存在的 `app_id` | — | 返回 `404` |
| APP-U-001-05 | 请求体非 JSON | 纯文本 | 返回 `400` |
| APP-U-001-06 | 传入未定义的字段 | `{"extra":"value"}` | 忽略未定义字段，返回 `200` |

#### 4.2.3 DELETE 请求

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| APP-DL-001-01 | 删除自己拥有的应用 | 返回 `204`，关联的 `OAuth2UserAuthorization` 也被删除 |
| APP-DL-001-02 | 删除不存在的应用 | 返回 `404` |
| APP-DL-001-03 | 删除不属于自己的应用 | 返回 `404` |
| APP-DL-001-04 | 删除后 GET 该应用 | 返回 `404` |

### 5.3 POST /api/v1/oauth/apps/<app_id>/refresh —— 刷新应用密钥

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| APP-R-001-01 | 刷新自己应用的密钥 | 返回 `200`，新的 `client_secret` 与旧的不同 |
| APP-R-001-02 | 刷新不存在的应用 | 返回 `404` |
| APP-R-001-03 | 刷新不属于自己的应用 | 返回 `404` |
| APP-R-001-04 | 刷新后使用旧 secret 请求 Token | `TokenView` 返回 `401 invalid_client` |
| APP-R-001-05 | 连续刷新两次 | 第一次的 secret 已失效 |

### 5.4 GET /api/v1/oauth/authorized —— 已授权应用列表

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| AUTH-L-001-01 | 用户授权了多个应用 | 返回 `200`，`data` 按 `-authorized_at` 排序 |
| AUTH-L-001-02 | 授权被撤销的应用 | 因过滤 `is_active=True` 不显示 |
| AUTH-L-001-03 | 用户无授权 | 返回 `200`，`data` 为空数组 |
| AUTH-L-001-04 | 未认证 | 返回 `401` |

### 5.5 POST /api/v1/oauth/authorized/<auth_id>/revoke —— 撤销授权

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| AUTH-RV-001-01 | 撤销自己有效的授权 | 返回 `200`，`message: revoked`，数据库 `is_active=false`, `revoked_at` 有值 |
| AUTH-RV-001-02 | 撤销不存在的授权 | 返回 `404` |
| AUTH-RV-001-03 | 撤销不属于自己的授权 | 返回 `404` |
| AUTH-RV-001-04 | 重复撤销同一授权 | 第二次返回 `200`，状态无变化 |
| AUTH-RV-001-05 | 撤销后该应用使用 access_token 请求 userinfo | 返回 `401`，因 Token 虽然可能还在，但 `OAuth2UserAuthorization.is_active=False`？（需确认业务逻辑） |

---

## 6. 通用安全测试矩阵

### 6.1 SQL 注入

| 编号 | 接口 | 注入点 | Payload 示例 | 期望结果 |
|:---:|------|--------|-------------|---------|
| SQL-001 | 所有接口 | URL 参数 / 查询字符串 | `?page=1 AND 1=1` / `?page=1; DROP TABLE users;--` | 无 SQL 注入漏洞，不执行恶意语句 |
| SQL-002 | Mail 详情 | `msg_id` | `/mail/' OR '1'='1` | Django ORM 使用参数化查询，返回 `404` |
| SQL-003 | OAuth 应用管理 | `app_id` | `apps/' OR 1=1 --` | `OAuth2Application.objects.get(id=…)` 参数化查询，返回 `404` |
| SQL-004 | 登录 | `email` / `password` | `email="admin' OR '1'='1"` | IMAP 验证不受 SQL 注入影响，`get_or_create` 使用参数化查询 |

### 6.2 XSS（跨站脚本攻击）

| 编号 | 接口 | 注入点 | Payload 示例 | 期望结果 |
|:---:|------|--------|-------------|---------|
| XSS-001 | 邮件发送 | `subject` / `body` | `<script>alert('xss')</script>` | 邮件内容原样存储/发送，前端展示时需转义 HTML |
| XSS-002 | 邮件详情 | `body_html` | 同上 | 返回的 JSON 中 `body` 字段包含原始 HTML，前端需安全渲染 |
| XSS-003 | 应用创建 | `name` / `description` | `<img src=x onerror=alert(1)>` | 存储到数据库，前端展示时需转义 |
| XSS-004 | OAuth 授权 | `state` | `?<script>alert(1)</script>` | 返回 JSON 时不执行脚本 |

### 6.3 CSRF（跨站请求伪造）

| 编号 | 接口 | 场景 | 期望结果 |
|:---:|------|------|---------|
| CSRF-001 | POST /api/v1/auth/login | 跨站伪造登录请求 | 因接口无 State Token / CSRF Token，如果被窃取请求体仍可登录 |
| CSRF-002 | POST /api/v1/mail/send | 伪造发送邮件请求 | 需从请求头解析 Bearer Token，跨站无法提供 |
| CSRF-003 | POST /api/v1/oauth/apps | 伪造创建应用请求 | 同上，依赖 Bearer Token |
| CSRF-004 | POST /oauth/authorize | 跨站伪造授权 | 需先登录，且 POST 数据包含 `approved` 决策，需确认前端确认流程 |

> **注意**：虽然视图使用了 `csrf_exempt`，但 OAuth2 邮件发送等敏感操作依赖 Bearer Token，天然具备一定的 CSRF 防御能力。仍需注意 Cookie 认证场景下的 CSRF 风险。

### 6.4 认证 / 授权绕过

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| AUTH-B-001 | 使用已删除用户的 Bearer Token 访问 mail 接口 | `get_auth_user_session` 返回 `None`，返回 `401` |
| AUTH-B-002 | 使用篡改后的 UUID 作为 Token | `UserSession.DoesNotExist`，返回 `401` |
| AUTH-B-003 | 使用已过期但未被清理的 Token | `session.is_expired` 检测并删除，返回 `401` |
| AUTH-B-004 | 使用 OAuth2 AccessToken 替代 UserSession Token 访问 mail 接口 | `UserSession.objects.get(id=token)` 抛出 `DoesNotExist`，返回 `401`（两个认证体系隔离） |
| AUTH-B-005 | 用户 A 的 Token 访问用户 B 的邮件详情 | 若 `msg_id` 属主校验缺失，可能返回用户 B 的邮件（需确认 `MailDetailView` 是否过滤 user_account） |
| AUTH-B-006 | 使用 OAuth2 AccessToken 访问 `user_views` | `get_authenticated_user` 支持两种 token，应能正确识别用户 |
| AUTH-B-007 | Token 注销后并发请求 | 第一个请求通过，第二个请求应返回 `401` |

### 6.5 敏感信息泄露

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| LEAK-001 | 错误响应中包含堆栈跟踪 | 生产环境 `DEBUG=False` 时不应返回完整堆栈 |
| LEAK-002 | `client_secret` 在 GET 接口中返回 | `UserAppsView.get` 不返回 `client_secret`（仅创建时返回一次） |
| LEAK-003 | 密码明文存储在日志中 | 日志中不应出现明文密码 |
| LEAK-004 | `_encrypt_password` 算法可被逆向 | 当前使用简单 XOR，需评估加密强度 |

---

## 7. 性能与并发测试建议

### 7.1 并发负载测试

| 编号 | 场景 | 工具建议 | 期望指标 |
|:---:|------|---------|---------|
| PERF-001 | 100 用户同时登录 | Locust / JMeter | IMAP 连接池不超过上限，响应时间 < 5s（依赖 IMAP 服务器） |
| PERF-002 | 100 用户同时拉取 inbox | Locust | 数据库连接池无泄漏，无死锁 |
| PERF-003 | 高频 Token 刷新（1000 QPS） | wrk / hey | 数据库写入性能，无重复 token 冲突 |
| PERF-004 | 超大分页请求 | `page_size=99999` | 超时或内存溢出风险，需限制 `page_size` 最大值 |

### 7.2 边界值测试

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| BOUND-001 | `page_size=1` | 仅返回 1 条 |
| BOUND-002 | `page_size=0` | 返回空数组，无异常 |
| BOUND-003 | `page=0` | 等价于 `page=1` |
| BOUND-004 | `page=9223372036854775807` (Long.MAX) | 无记录，返回空数组 |
| BOUND-005 | 邮件 `body` 发送空字符串 | `SMTPMailService` 正常发送空消息 |
| BOUND-006 | 邮件 `subject` 长度 1024+ 字符 | SMTP 服务器可能截断或拒绝 |
| BOUND-007 | 并发同步同一邮箱 | 连接池线程锁正常工作 |

### 7.3 网络异常测试

| 编号 | 场景 | 期望结果 |
|:---:|------|---------|
| NET-001 | IMAP 服务器连接超时（响应 > 30s） | 返回 `500 imap_error`，无进程挂起 |
| NET-002 | SMTP 服务器 RST（端口拒绝） | 返回 `500 smtp_error` |
| NET-003 | DNS 解析失败 | 返回 `500`，异常信息包含 DNS 错误 |
| NET-004 | 数据库连接断开 | Django ORM 自动重连或报错 `500` |
| NET-005 | Redis 连接断开（若启用缓存） | 降级从数据库读取，不崩溃 |

---

## 附录 A：测试环境准备

### A.1 依赖安装

```bash
cd /workspace/gitlab/StarlightMail/backend
pip install -r requirements.txt  # 假设存在
```

### A.2 数据库初始化

```bash
python manage.py migrate
python manage.py loaddata fixtures/test_data.yaml  # 如有
```

### A.3 测试数据

- 测试邮箱：`test@els.edu.rs` / `password123`（需在测试 IMAP 服务器创建）
- 测试应用：通过 `UserAppsView` 创建，记录 `client_id` 和 `client_secret`

### A.4 运行自动化测试

```bash
pytest apps/
# 或
python manage.py test apps.accounts.tests apps.mail.tests apps.oauth2.tests
```

---

## 8. 测试文件清单与维护规则

### 8.1 测试文件索引

| 模块 | 测试文件 | 覆盖内容 | 测试数量 |
|------|---------|---------|---------|
| accounts | `test_crypto.py` | Fernet 加密/解密/密钥旋转 | 11 |
| accounts | `test_models.py` | User/UserSession/ActivationToken 模型方法 | 28 |
| accounts | `test_services.py` | 登录/激活/会话解析/登出业务逻辑 | 23 |
| accounts | `test_views.py` | Login/Activate/Logout/Me/Profile/Password HTTP 视图 | 27 |
| admin | `test_models.py` | AdminUser/AdminSession 模型方法 | 8 |
| admin | `test_auth.py` | _resolve_admin_session/require_staff 鉴权 | 8 |
| admin | `test_views.py` | Admin Login/Logout/Me/Dashboard/Users/Stats 视图 | 28 |
| admin | `test_signals.py` | sync_admin_users YAML 同步 | 7 |
| mail | `test_services.py` | _ensure_default_folders/_extract_uid_state | 7 |
| mail | `test_views.py` | Folders/Emails/Send/Sync/Read/Flag/Move/Drafts 视图 | 28 |
| oauth2 | `test_models.py` | 辅助函数/Application/AuthorizationCode/AccessToken/RefreshToken/UserAuthorization | 21 |
| oauth2 | `test_views_core.py` | Authorize/Token/UserInfo/安全测试 | 28 |
| oauth2 | `test_views_user.py` | App CRUD/Refresh/Authorized/Revoke | 24 |

**总计**: 299 passed, 1 skipped

### 8.2 修改功能时必须执行的步骤

1. **添加新功能**：同时添加对应的测试文件和测试用例，并更新本文档
2. **修改现有功能**：更新受影响的测试用例，确保测试仍然通过
3. **删除功能**：删除对应的测试用例，更新本文档

### 8.3 运行测试

```bash
# 运行全部测试
pytest apps/ -v --tb=short

# 运行单个模块
pytest apps/accounts/tests/ -v
pytest apps/admin/tests/ -v
pytest apps/mail/tests/ -v
pytest apps/oauth2/tests/ -v

# 运行单个测试文件
pytest apps/accounts/tests/test_views.py -v

# 运行单个测试类
pytest apps/admin/tests/test_views.py::TestAdminLoginView -v
```

---

**文档版本**: v2.0
**最后更新**: 2026-07-01
**维护团队**: StarlightMail QA Team
