# StarlightMail 数据库重新设计方案

## 一、现有问题总结

| 问题 | 影响 | 严重程度 |
|------|------|----------|
| `accounts` App 无 models，Session 存内存 | 重启丢失所有登录态，无法审计 | 🔴 严重 |
| `oauth2` App 无 models，Token/Code 存内存 | 重启丢失所有授权，无法撤销，不可扩展 | 🔴 严重 |
| `UserMailAccount` 无 user 外键 | 无法区分系统用户与邮箱账号的归属关系 | 🔴 严重 |
| 邮件附件无独立存储 | 大附件撑爆 `body_html` 字段，无法按需加载 | 🟡 中等 |
| 无联系人表 | 每次列表都存原始字符串，无法做通讯录、自动补全 | 🟡 中等 |
| 无邮件域名管理表 | 域名配置硬编码在 YAML，无法动态增删 | 🟡 中等 |
| 无用户设置/偏好表 | 无法存储签名、语言、主题等个性化配置 | 🟢 低 |
| 无审计日志 | 安全事件无法追溯 | 🟡 中等 |

---

## 二、新数据库 ER 图（文字版）

```
┌─────────────────────────────────────────────────────────────────────┐
│                        accounts 应用                                │
│                                                                     │
│  ┌──────────────┐    ┌──────────────┐    ┌────────────────────┐     │
│  │   User       │───<│ UserSession  │                               │
│  │ (系统用户)    │    │ (登录会话)    │                               │
│  └──────┬───────┘    └──────────────┘                               │
│         │                                                           │
│         │ 1:N                                                       │
│         ▼                                                           │
│  ┌──────────────────┐                                               │
│  │ UserMailAccount  │                                               │
│  │ (用户邮箱账号)    │                                               │
│  └──────┬───────────┘                                               │
│         │                                                           │
└─────────┼───────────────────────────────────────────────────────────┘
          │
          │ 1:N
          ▼
┌─────────────────────────────────────────────────────────────────────┐
│                      mail 应用                               │
│                                                                     │
│  ┌──────────────┐    ┌──────────────┐    ┌────────────────────┐     │
│  │  SyncedMail  │───<│MailAttachment│    │   MailContact      │     │
│  │ (缓存邮件)    │    │ (邮件附件)    │    │ (联系人)            │     │
│  └──────────────┘    └──────────────┘    └────────────────────┘     │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────┐
│                        oauth2 应用                                  │
│                                                                     │
│  ┌──────────────────┐                                               │
│  │ OAuth2Application│───> User (FK)                                │
│  │ (第三方应用)      │                                               │
│  └──────┬───────────┘                                               │
│         │                                                           │
│         ├────< OAuth2AuthorizationCode                              │
│         ├────< OAuth2AccessToken                                    │
│         └────< OAuth2RefreshToken                                   │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 三、新表详细设计

### 3.1 accounts 应用 — 用户与会话

#### `users` — 系统用户表（替代 Django 内置 auth_user 的裸用）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | BigAutoField | PK | 自增主键 |
| email | EmailField | UNIQUE, INDEX | 登录邮箱 |
| username | CharField(64) | UNIQUE | 用户名 |
| password | CharField(128) | | bcrypt 哈希（本地注册时用） |
| display_name | CharField(128) | | 显示名称 |
| avatar_url | URLField(512) | | 头像地址 |
| is_active | BooleanField | DEFAULT True | 是否激活 |
| is_staff | BooleanField | DEFAULT False | 是否管理员 |
| is_superuser | BooleanField | DEFAULT False | 超级管理员 |
| last_login | DateTimeField | NULLABLE | 最后登录时间 |
| created_at | DateTimeField | AUTO | 创建时间 |
| updated_at | DateTimeField | AUTO | 更新时间 |

#### `user_sessions` — 登录会话表（替代内存 `MAIL_SESSIONS`）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | UUIDField | PK | 会话 ID（即 access_token） |
| user | FK → users | INDEX | 所属用户 |
| email | EmailField | | 当前登录的邮箱 |
| password_encrypted | CharField(256) | | 加密存储的邮箱密码（AES） |
| expires_at | DateTimeField | | 过期时间 |
| created_at | DateTimeField | AUTO | 创建时间 |
| ip_address | GenericIPAddressField | NULLABLE | 登录 IP |
| user_agent | CharField(512) | | 客户端标识 |

---

### 3.2 mail 应用 — 邮件服务

#### `user_mail_accounts` — 用户邮箱账号（改造）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | UUIDField | PK | |
| user | FK → users | INDEX | **【新增】归属用户** |
| email | EmailField | UNIQUE, INDEX | 邮箱地址 |
| display_name | CharField(128) | | **【新增】** 账号别名 |
| is_primary | BooleanField | DEFAULT False | **【新增】** 是否主账号 |
| is_first_synced | BooleanField | DEFAULT False | |
| last_synced_at | DateTimeField | NULLABLE | |
| created_at | DateTimeField | AUTO | |
| updated_at | DateTimeField | AUTO | |
| **UNIQUE** | | (user, email) | 同一用户下邮箱不重复 |

#### `synced_mails` — 缓存邮件（改造）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | UUIDField | PK | |
| user_account | FK → user_mail_accounts | INDEX | 所属邮箱 |
| imap_uid | CharField(64) | INDEX | IMAP UID |
| folder | CharField(128) | INDEX | 文件夹 |
| subject | CharField(1024) | | 主题 |
| sender | CharField(512) | | 发件人 |
| sender_contact | FK → mail_contacts | NULLABLE, **【新增】** | 关联联系人 |
| date | DateTimeField | INDEX | 发送时间 |
| message_id | CharField(512) | INDEX | Message-ID |
| body_preview | TextField | | 正文摘要 |
| body_html | TextField | | HTML 正文 |
| body_text | TextField | | 纯文本正文 |
| is_read | BooleanField | INDEX | 已读 |
| is_deleted | BooleanField | INDEX | 已删除（软删除） |
| is_starred | BooleanField | INDEX | **【新增索引】** 星标 |
| has_attachments | BooleanField | DEFAULT False | **【新增】** 是否有附件 |
| synced_at | DateTimeField | AUTO | |
| created_at | DateTimeField | AUTO | |
| **UNIQUE** | | (user_account, folder, imap_uid) | |
| **INDEX** | | (user_account, folder, date) | |
| **INDEX** | | (user_account, is_read, is_deleted) | |

#### `mail_attachments` — 邮件附件表（新增）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | UUIDField | PK | |
| mail | FK → synced_mails | INDEX | 所属邮件 |
| filename | CharField(255) | | 原始文件名 |
| content_type | CharField(127) | | MIME 类型 |
| size | PositiveIntegerField | | 文件大小（字节） |
| storage_path | CharField(512) | | 存储路径/对象键 |
| content | BinaryField | | 小附件直接存二进制 |
| created_at | DateTimeField | AUTO | |

#### `mail_contacts` — 联系人表（新增）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | UUIDField | PK | |
| user | FK → users | INDEX | 所属用户 |
| email | EmailField | INDEX | 联系人邮箱 |
| display_name | CharField(128) | | 显示名 |
| organization | CharField(255) | | 所属组织 |
| is_favorite | BooleanField | DEFAULT False | 是否常用 |
| last_used_at | DateTimeField | NULLABLE | 最后使用时间 |
| created_at | DateTimeField | AUTO | |
| **UNIQUE** | | (user, email) | 同一用户下联系人不重复 |

---

### 3.3 oauth2 应用 — OAuth2 Provider

#### `oauth2_applications` — 第三方应用注册表（从 YAML 迁移到 DB）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | BigAutoField | PK | |
| client_id | CharField(128) | UNIQUE | 客户端 ID |
| client_secret | CharField(256) | | 客户端密钥（bcrypt） |
| name | CharField(255) | | 应用名称 |
| description | TextField | | 应用描述 |
| owner | FK → users | NULLABLE | 所属开发者 |
| redirect_uris | JSONField | | 允许的回调地址列表 |
| allowed_scopes | JSONField | | 允许的 scope 列表 |
| is_confidential | BooleanField | DEFAULT True | 是否机密客户端 |
| is_active | BooleanField | DEFAULT True | |
| created_at | DateTimeField | AUTO | |
| updated_at | DateTimeField | AUTO | |

#### `oauth2_authorization_codes` — 授权码表（新增）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | BigAutoField | PK | |
| code | CharField(64) | UNIQUE, INDEX | 授权码 |
| application | FK → oauth2_applications | INDEX | |
| user | FK → users | INDEX | 授权用户 |
| redirect_uri | CharField(512) | | 回调地址 |
| scope | CharField(512) | | 授权范围 |
| expires_at | DateTimeField | | 过期时间 |
| is_used | BooleanField | DEFAULT False | **是否已兑换** |
| code_challenge | CharField(256) | NULLABLE | PKCE code_challenge |
| code_challenge_method | CharField(10) | NULLABLE | PKCE 方法 |
| created_at | DateTimeField | AUTO | |

#### `oauth2_access_tokens` — 访问令牌表（新增）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | BigAutoField | PK | |
| token | CharField(256) | UNIQUE, INDEX | 令牌值 |
| application | FK → oauth2_applications | INDEX | |
| user | FK → users | INDEX | |
| scope | CharField(512) | | 授权范围 |
| expires_at | DateTimeField | | 过期时间 |
| revoked_at | DateTimeField | NULLABLE | 撤销时间（NULL=有效） |
| created_at | DateTimeField | AUTO | |

#### `oauth2_refresh_tokens` — 刷新令牌表（新增）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | BigAutoField | PK | |
| token | CharField(256) | UNIQUE, INDEX | 令牌值 |
| application | FK → oauth2_applications | INDEX | |
| user | FK → users | INDEX | |
| access_token | FK → oauth2_access_tokens | 关联 | |
| scope | CharField(512) | | 授权范围 |
| expires_at | DateTimeField | | 过期时间 |
| revoked_at | DateTimeField | NULLABLE | 撤销时间 |
| created_at | DateTimeField | AUTO | |

---

## 四、与旧表的映射关系

| 旧表/结构 | 新表 | 变更说明 |
|-----------|------|----------|
| Django 内置 auth_user | `users` | 自定义用户模型，支持邮箱登录 |
| 内存 `MAIL_SESSIONS` | `user_sessions` | 持久化到数据库 |
| 内存 `REGISTERED_CLIENTS` | `oauth2_applications` | 从 YAML 迁移到 DB |
| 内存 `AUTHORIZATION_CODES` | `oauth2_authorization_codes` | 持久化 + 单次使用 |
| 内存 `ACCESS_TOKENS` | `oauth2_access_tokens` | 持久化 + 可撤销 |
| 内存 `REFRESH_TOKENS` | `oauth2_refresh_tokens` | 持久化 + 可撤销 |
| YAML `mail_domains` | `mail_domains` | 动态管理 |
| `user_mail_accounts` | `user_mail_accounts` | **改造**：增加 user FK |
| `synced_mails` | `synced_mails` | **改造**：增加 sender_contact FK + has_attachments |
| — | `mail_contacts` | **新增**：联系人/通讯录 |
| — | `mail_attachments` | **新增**：附件独立存储 |

---

## 五、实施步骤

1. 创建 `AUTH_USER_MODEL = "accounts.User"` 并写好 accounts/models.py
2. 写好 oauth2/models.py（Application / Code / Token）
3. 改造 mail/models.py（增加字段 + 新表）
4. 生成迁移文件并执行 `makemigrations` + `migrate`
5. 更新各模块 views/services 代码，从内存读取改为 DB 读取
6. 运行 `python manage.py makemigrations` 验证迁移无误
