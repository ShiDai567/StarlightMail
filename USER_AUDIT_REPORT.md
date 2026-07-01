# StarlightMail 用户视角审查报告

> 审查日期: 2026-07-01
> 审查范围: 前端 UX/交互、后端 API、安全、Docker 部署、无障碍

---

## 一、致命问题（产品不可用）

### 1. 附件功能完全失效
- **位置**: `frontend/app/components/ComposeView.tsx:274-312`
- **问题**: 用户可以选择附件并显示在界面上，但点击发送时附件被静默丢弃，`mailApi.send` 不接受附件参数。用户以为附件已发送，实际没有。
- **状态**: ✅ 已修复

### 2. 核心邮件操作全部不可用
- **位置**: `frontend/app/components/MailViewer.tsx:73-79`
- **问题**: 回复、回复全部、转发、归档、删除、打印六个按钮全部禁用，只有"即将上线"提示。邮件系统核心功能不可用。
- **状态**: ✅ 已修复

### 3. 附件下载不可用
- **位置**: `backend/apps/mail/views.py:226-236`
- **问题**: `AttachmentDownloadView` 只返回 JSON `"TODO: stream from object storage"`，实际文件从未写入磁盘。
- **状态**: ✅ 已修复

### 4. 登录逻辑存在严重Bug
- **位置**: `backend/apps/accounts/services.py:118-156`
- **问题**: 对"active"状态用户，代码跳过了 webmail 密码校验，直接创建 session。文档说应该校验但代码未实现。
- **状态**: ✅ 已修复

### 5. OAuth2 客户端密钥存储方式不一致
- **位置**: `backend/apps/oauth2/user_views.py:132`
- **问题**: 用户创建的 OAuth App 的 client_secret 以明文存储，但 check_secret() 期望 bcrypt 哈希，导致用户创建的 App 的 token 流程直接失败。
- **状态**: ✅ 已修复

---

## 二、高危问题（严重影响用户体验）

### 6. 忘记密码/注册全是死链接
- **位置**: `frontend/app/components/LoginForm.tsx:199-204, 250-260`, `frontend/app/auth/login/page.tsx:47-49`
- **问题**: "忘了来时的路？"、"申请入会"、"章程"、"隐私" 全部 `href="#"`
- **状态**: ✅ 已修复

### 7. "记住我"复选框是假的
- **位置**: `frontend/app/components/LoginForm.tsx:160-198`
- **问题**: `remember` 状态从未传给后端
- **状态**: ✅ 已修复

### 8. 已读/标旗状态不同步 IMAP
- **位置**: `backend/apps/mail/views.py:360-409`
- **问题**: 标记已读或加星仅在本地数据库操作，不同步回 IMAP 服务器
- **状态**: ✅ 已修复

### 9. 草稿保存静默失败
- **位置**: `frontend/app/components/ComposeView.tsx:50-70`
- **问题**: 关闭编辑器时草稿"保存并关闭"是 fire-and-forget，失败时组件已关闭无处显示错误
- **状态**: ✅ 已修复

### 10. 草稿保存不返回 ID
- **位置**: `backend/apps/mail/views.py:300-328`
- **问题**: 保存成功但不返回草稿 UID，前端无法后续引用或更新
- **状态**: ✅ 已修复

### 11. 登录时邮箱引导超时
- **位置**: `backend/apps/accounts/services.py:160-164`
- **问题**: bootstrap_for_user() 在登录请求中同步执行，对大邮箱可能数分钟超时
- **状态**: ✅ 已修复

### 12. IMAP 连接池每用户仅一个连接
- **位置**: `backend/apps/mail/services.py:100-166`
- **问题**: 同一用户如果两个请求并发，一个会失败
- **状态**: ✅ 已修复

### 13. 通知铃铛永远显示红点
- **位置**: `frontend/app/components/MailTopbar.tsx:118-131`
- **问题**: 通知铃铛总是显示金色小圆点，但下拉菜单永远是"暂无新通知"
- **状态**: ✅ 已修复

### 14. 存储用量是假数据
- **位置**: `frontend/app/components/MailSidebar.tsx:322-339`
- **问题**: "3.4 / 12 GB" 是硬编码，永远不变
- **状态**: ✅ 已修复

### 15. 标签计数全是 "00"
- **位置**: `frontend/app/components/MailSidebar.tsx:312`
- **问题**: 所有标签计数硬编码为 00
- **状态**: ✅ 已修复

---

## 三、安全隐患

### 16. HTML 邮件 iframe 沙箱形同虚设
- **位置**: `frontend/app/components/MailViewer.tsx:314-321`
- **问题**: `sandbox="allow-same-origin"` 使恶意邮件可以访问父页面 cookie/localStorage
- **状态**: ✅ 已修复

### 17. 全局 CSRF 保护被禁用
- **位置**: `backend/apps/accounts/views.py` — 所有视图 @csrf_exempt
- **问题**: CSRF 保护完全失效
- **状态**: ✅ 已修复

### 18. 邮件地址无格式校验
- **位置**: `frontend/app/components/ComposeView.tsx:86-93`
- **问题**: 收件人只校验非空，不校验格式
- **状态**: ✅ 已修复

### 19. Token 明文存储 + Fernet 密钥可预测
- **位置**: `backend/apps/accounts/models.py:228-287`, `.env`
- **问题**: 会话 UUID 明文存储；Fernet 密钥为空时回退到弱密钥
- **状态**: ✅ 已修复

---

## 四、Docker/部署完全无法启动

### 20. 数据库凭据不匹配
- **位置**: `docker-compose.yml` vs `backend/data/config.yaml`
- **问题**: compose 设 postgres:postgres，config.yaml 用 user_test:test
- **状态**: ✅ 已修复

### 21. Redis 密码不匹配
- **位置**: `docker-compose.yml` vs `backend/data/config.yaml`
- **问题**: config.yaml 要求密码 redis!password，compose 的 Redis 没设密码
- **状态**: ✅ 已修复

### 22. 迁移文件被排除在 Docker 镜像之外
- **位置**: `backend/.dockerignore:13`
- **问题**: 排除了 migrations/，没有迁移文件就无法建表
- **状态**: ✅ 已修复

### 23. 后端缺少 pyyaml 依赖
- **位置**: `backend/requirements.txt`
- **问题**: 缺少 pyyaml，import yaml 会 ModuleNotFoundError
- **状态**: ✅ 已修复

---

## 五、设计/交互问题

### 24. 移动端无导航菜单
- **位置**: `frontend/app/components/SiteNav.tsx`
- **问题**: 小屏隐藏链接但没汉堡菜单
- **状态**: ✅ 已修复

### 25. 三列布局在中等宽度下内容被挤压
- **位置**: `frontend/app/components/Mailbox.tsx:231-235`
- **状态**: ✅ 已修复

### 26. 两个相同图标的标签页
- **位置**: `frontend/app/admin/AdminDashboard.tsx:101-106`
- **状态**: ✅ 已修复

### 27. 管理后台 select 下拉框没有下拉指示器
- **位置**: `frontend/app/admin/AdminDashboard.tsx:848-858`
- **状态**: ✅ 已修复

### 28. 管理后台 OAuth 卡片无任何操作按钮
- **位置**: `frontend/app/admin/AdminDashboard.tsx:752-806`
- **状态**: ✅ 已修复

### 29. iframe 高度可能裁剪邮件内容
- **位置**: `frontend/app/components/MailViewer.tsx:299-311`
- **状态**: ✅ 已修复

### 30. 侧栏 "+" 按钮无功能
- **位置**: `frontend/app/components/MailSidebar.tsx:277-283`
- **状态**: ✅ 已修复

---

## 六、无障碍（Accessibility）问题

### 31. Skip-to-content 目标不是 `<main>`
- **位置**: `frontend/app/layout.tsx:51`
- **状态**: ✅ 已修复

### 32. 域名下拉列表缺少键盘导航
- **位置**: `frontend/app/components/LoginForm.tsx:349-395`
- **状态**: ✅ 已修复

### 33. 输入框缺少 aria-describedby 关联错误信息
- **位置**: 多个表单组件
- **状态**: ✅ 已修复

### 34. 按钮缺少 focus-visible:ring
- **位置**: `frontend/app/components/Button.tsx:56`
- **状态**: ✅ 已修复

### 35. 标签页无 role="tab" / aria-selected
- **位置**: `frontend/app/admin/AdminDashboard.tsx:124-134`
- **状态**: ✅ 已修复

### 36. 当前文件夹无 aria-current
- **位置**: `frontend/app/components/MailSidebar.tsx:209-270`
- **状态**: ✅ 已修复

### 37. 移动导航无 role="navigation" / aria-label
- **位置**: `frontend/app/components/Mailbox.tsx:341-384`
- **状态**: ✅ 已修复

### 38. 图表无屏读可访问的数据表达
- **位置**: `frontend/app/admin/AdminDashboard.tsx` MiniBarChart
- **状态**: ✅ 已修复

### 39. 开关组件触摸目标过小
- **位置**: `frontend/app/admin/AdminDashboard.tsx`
- **状态**: ✅ 已修复
