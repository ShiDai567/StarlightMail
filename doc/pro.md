# Webmail 后端数据库设计方案 (PostgreSQL)

本设计专为“账号即邮箱”且服务器配置统一（配置于后端文件）的 Webmail 系统定制。采用“首次登录使用 IMAP 授权码激活 -> 引导设置网站独立密码”的业务流程。

---

## 1. 用户表 (`users`)
用于存储 Webmail 系统的用户凭证、状态以及加密的 IMAP 同步授权码。

| 字段名 | 类型 | 约束 | 备注 |
| :--- | :--- | :--- | :--- |
| `id` | SERIAL / INT | PRIMARY KEY, AUTO_INCREMENT | 用户唯一自增 ID |
| `email_address` | VARCHAR(255) | UNIQUE, NOT NULL | 用户登录账号，同时也是真实邮箱地址 |
| `webmail_password_hash` | VARCHAR(255) | NULLABLE | 引导修改后的 **Webmail 本地登录密码** (BCrypt/Argon2 哈希)；首次登录前为 NULL |
| `imap_password_encrypted` | TEXT | NOT NULL | 加密存储的 **IMAP 授权码 / 应用密码**；用于后台 Worker 同步邮件 |
| `status` | VARCHAR(50) | DEFAULT 'pending' | 状态机：`pending` (待激活/首次登录), `active` (已设置新密码正常使用), `disabled` (禁用) |
| `last_login_at` | TIMESTAMP | NULLABLE | 上次登录时间 |
| `created_at` | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 账号自动激活/创建时间 |

---

## 2. 邮件文件夹表 (`mail_folders`)
映射远端邮箱的文件夹结构（如 INBOX、Sent 等），用于增量同步控制。

| 字段名 | 类型 | 约束 | 备注 |
| :--- | :--- | :--- | :--- |
| `id` | SERIAL / INT | PRIMARY KEY, AUTO_INCREMENT | 文件夹唯一自增 ID |
| `user_id` | INT | FOREIGN KEY (users.id) ON DELETE CASCADE | 所属用户 |
| `name` | VARCHAR(255) | NOT NULL | 前端显示的文件夹名称（如：收件箱、草稿箱） |
| `path` | VARCHAR(500) | NOT NULL | IMAP 服务器上的真实路径（如：`INBOX`、`INBOX.Sent`） |
| `parent_id` | INT | FOREIGN KEY (mail_folders.id) | 父文件夹 ID（用于支持树状嵌套文件夹，无则为 NULL） |
| `uid_validity` | BIGINT | NOT NULL | IMAP 缓存校验标识。若与服务器不一致，需清空本地该文件夹重新同步 |
| `uid_next` | BIGINT | NOT NULL | 下一个预期的 UID。用于**增量同步**，每次只需向服务器请求 `UID >= 本地uid_next` 的邮件 |
| `unread_count` | INT | DEFAULT 0 | 未读邮件计数缓存 |

### 核心索引
```sql
CREATE INDEX idx_folders_user ON mail_folders(user_id);

```

---

## 3. 邮件元数据表 (`emails`)

核心表。**只存储邮件头（Header）信息**，绝不存储正文和附件。这能极大保证邮件列表的分页查询速度。

| 字段名 | 类型 | 约束 | 备注 |
| --- | --- | --- | --- |
| `id` | BIGSERIAL / BIGINT | PRIMARY KEY, AUTO_INCREMENT | 邮件本地唯一 ID |
| `user_id` | INT | FOREIGN KEY (users.id) ON DELETE CASCADE | 所属用户 |
| `folder_id` | INT | FOREIGN KEY (mail_folders.id) ON DELETE CASCADE | 所属文件夹 |
| `msg_uid` | BIGINT | NOT NULL | 该邮件在远端 IMAP 文件夹内的**唯一 UID**（核心同步标识） |
| `message_id` | VARCHAR(255) | NULLABLE | 标准邮件头中的 `Message-ID` |
| `from_address` | VARCHAR(255) | NOT NULL | 发件人邮箱地址 |
| `from_name` | VARCHAR(255) | NULLABLE | 发件人备注名称 |
| `to_addresses` | TEXT | NOT NULL | 收件人地址列表（多收件人推荐用 JSON 字符串或逗号分隔的文本存储） |
| `cc_addresses` | TEXT | NULLABLE | 抄送人地址列表 |
| `subject` | TEXT | NULLABLE | 邮件主题 |
| `mail_date` | TIMESTAMP | NOT NULL | 邮件实际发送/接收的时间（投递时间） |
| `synced_at` | TIMESTAMP | DEFAULT CURRENT_TIMESTAMP | 本地数据库同步入库时间 |
| `is_read` | BOOLEAN | DEFAULT FALSE | 是否已读 |
| `is_flagged` | BOOLEAN | DEFAULT FALSE | 是否标记（红旗/星标） |
| `has_attachments` | BOOLEAN | DEFAULT FALSE | 是否包含附件 |
| `size` | INT | NOT NULL | 邮件总大小（字节 Byte） |

### 核心索引（非常关键）

```sql
-- 1. 唯一索引：防止增量同步时，同一个文件夹下引入重复 UID 的邮件
CREATE UNIQUE INDEX idx_folder_uid ON emails(folder_id, msg_uid);

-- 2. 复合索引：极大加速用户点击某个文件夹查看邮件列表时的分页速度 (ORDER BY mail_date DESC)
CREATE INDEX idx_emails_folder_date ON emails(folder_id, mail_date DESC);

```

---

## 4. 邮件正文表 (`email_contents`)

垂直分表。将大字段（Text/HTML）与元数据隔离，避免大文本阻塞邮件列表的日常查询。

| 字段名 | 类型 | 约束 | 备注 |
| --- | --- | --- | --- |
| `email_id` | BIGINT | PRIMARY KEY, FOREIGN KEY (emails.id) ON DELETE CASCADE | 关联的邮件 ID（一对一关系） |
| `body_text` | TEXT | NULLABLE | 纯文本格式的邮件正文 |
| `body_html` | TEXT | NULLABLE | HTML 格式的邮件正文（前端渲染主要使用此字段） |

> 💡 **大数据量架构优化提示**：如果系统上线后邮件量极其庞大，建议将 `body_html` 和 `body_text` 转换为 `.html` / `.txt` 文件，直接上传到**分布式对象存储（如 MinIO / AWS S3）**中，此表可精简为只存一个对象存储的 `URL` 或 `Key`。

---

## 5. 附件表 (`attachments`)

用于记录和管理邮件中包含的附件。

| 字段名 | 类型 | 约束 | 备注 |
| --- | --- | --- | --- |
| `id` | SERIAL / INT | PRIMARY KEY, AUTO_INCREMENT | 附件唯一自增 ID |
| `email_id` | BIGINT | FOREIGN KEY (emails.id) ON DELETE CASCADE | 所属邮件 ID |
| `filename` | VARCHAR(255) | NOT NULL | 附件原始文件名 |
| `content_type` | VARCHAR(100) | NOT NULL | 附件 MIME 类型（如 `application/pdf`, `image/jpeg`） |
| `file_size` | INT | NOT NULL | 附件大小（字节 Byte） |
| `storage_path` | VARCHAR(500) | NOT NULL | 附件在服务器本地磁盘或对象存储中的**实际存储路径/Key** |
| `content_id` | VARCHAR(255) | NULLABLE | 邮件正文内嵌图片渲染专用的 `Content-ID` (CID)；非内嵌附件则为 NULL |

---

## 6. 核心业务流程伪代码指南

### A. 用户首次/常规登录逻辑 (Login Flow)

```
用户输入 (Email + Password)
   │
   ├─► 1. 查库: 如果 user 不存在 或 status == 'pending'
   │       │
   │       └─► 拿 Password 去连 IMAP 服务器 (当作授权码验证)
   │               ├─► 成功: 
   │               │     - 加密 Password 存入 `imap_password_encrypted`
   │               │     - 提示前端跳转到「强制设置 Webmail 新密码页面」
   │               └─► 失败: 返回“账号或授权码错误”
   │
   └─► 2. 查库: 如果 status == 'active'
           │
           └─► 校验本地 `webmail_password_hash`
                   ├─► 成功: 签发 Token 正常登录
                   └─► 失败: 返回“密码错误”

```

### B. 后台同步任务逻辑 (Worker Sync Flow)

```
定时任务触发 / 队列触发
   │
   ├─► 1. 取出用户的 `email_address` 和解密后的 `imap_password_encrypted`
   ├─► 2. 读取后端配置文件的 IMAP_HOST 和 PORT 建立连接并登录
   ├─► 3. 获取远端文件夹最新 `UIDNEXT`，与本地 `mail_folders.uid_next` 对比
   └─► 4. 如果远端更大，发起差量抓取：`FETCH 本地uid_next:远端UIDNEXT`
           │
           ├─► 解析邮件头 ──► 批量插入 `emails` 表
           └─► 更新本地 `mail_folders.uid_next = 远端UIDNEXT`

```