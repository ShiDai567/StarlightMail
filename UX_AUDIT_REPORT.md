# StarlightMail — 用户体验审计报告

基于对项目全部前端代码的深度审查，以下是从用户体验角度发现的问题，按严重程度排列。

---

## 🔴 严重 (Critical) — ✅ 全部已修复

| # | 问题 | 修复方案 | 修改文件 |
|---|------|---------|---------|
| C1 | **Session 过期无主动检测** | 添加每分钟定时器检测 `expiresAt`，过期时清 token 并带 `?reason=expired` 跳转登录 | `hooks/useAuth.ts` |
| C2 | **登录后 redirect 丢失** | LoginForm 从 `useSearchParams` 读取 redirect 参数，登录成功后跳转至原始页面 | `app/components/LoginForm.tsx`, `app/auth/login/page.tsx` |
| C3 | **无 React Error Boundary** | 新增 `ErrorBoundary` 组件包裹 `<body>`，WebGL 崩溃时显示优雅降级 UI + "回到夜空" 按钮 | `app/components/ErrorBoundary.tsx`, `app/layout.tsx` |
| C4 | **OAuth client_secret 存于 localStorage** | 改为 `sessionStorage` 存储，关闭标签页即清除 | `app/oauth/callback/page.tsx` |

## 🟠 高 (High) — ✅ 全部已修复

| # | 问题 | 修复方案 | 修改文件 |
|---|------|---------|---------|
| H1 | **所有 label 缺少 htmlFor/id** | 为所有 label 添加 `htmlFor`，为所有 input 添加 `id`（LoginForm、SetPasswordForm、ComposeView、SettingsView、OAuth detail/new） | 多个组件 |
| H2 | **Checkbox 用 `<span onClick>` 实现** | 添加 `role="checkbox"`、`aria-checked`、`tabIndex={0}`、`onKeyDown` 支持 Space/Enter | `LoginForm.tsx`, `OAuthCredentialsReveal.tsx`, `oauth/new/page.tsx` |
| H3 | **邮件操作按钮全是空壳** | ToolbarButton 添加 `disabled` prop 和 `title` tooltip，按钮标记为"即将上线" | `MailViewer.tsx` |
| H4 | **通知铃铛无动作** | 添加 `onClick` 切换下拉面板，展示通知列表（暂无通知） | `MailTopbar.tsx` |
| H5 | **⌘K 快捷键提示但未实现** | 添加 `keydown` 事件监听 `(Cmd/Ctrl)+K` 自动聚焦搜索框 | `MailTopbar.tsx` |
| H6 | **Compose 草稿保存失败静默吞错** | `.catch()` 中设置 `draftError` 状态，显示 5 秒错误提示 | `ComposeView.tsx` |
| H7 | **Starred 文件夹只查 Inbox** | 改写 `fetchPage` 对 starred 文件夹遍历所有 folder 查询星标邮件 | `hooks/useMailbox.ts` |
| H8 | **移动端菜单按钮空操作** | 绑定 `setMobileSidebarOpen(true)` 打开侧边栏 | `Mailbox.tsx`, `MailSidebar.tsx` |
| H9 | **OAuth 授权后登录态丢失** | 修复为构建含完整 consent 参数的 redirect URL，登录后自动回到授权流程 | `oauth/consent/page.tsx` |

## 🟡 中等 (Medium) — ✅ 全部已修复

| # | 问题 | 修复方案 | 修改文件 |
|---|------|---------|---------|
| M1 | **WebGL 无降级** | 检测 WebGL 失败后渲染 CSS 渐变 fallback | `Nebula.tsx` |
| M2 | **StarField DPR 不响应变化** | 在 resize handler 中重新获取 `devicePixelRatio` | `StarField.tsx` |
| M3 | **骨架屏固定 5 项** | SkeletonList 接受 `count` 参数，基于 total 动态计算 | `MailList.tsx` |
| M4 | **Settings 密码修改无强度指示器** | 添加 `StrengthMeter` + `scoreStrength` | `SettingsView.tsx` |
| M5 | **Settings 密码框无显示/隐藏切换** | FieldInput 支持 `onToggleVisibility`/`showPassword`，添加 Eye/EyeSlash 切换 | `SettingsView.tsx` |
| M6 | **退出登录无确认弹窗** | 点击退出先显示"确认退出？"+ 确认/取消按钮 | `SettingsView.tsx` |
| M7 | **OAuth Scope 截断无提示** | `scopes.slice(0, 4)` 后添加 `+N` 文字 | `OAuthAppCard.tsx`, `OAuthDashboard.tsx` |
| M8 | **附件无法下载** | 改用 `<a>` 包裹附件卡片，添加 `href` 和 `download` 属性 | `MailViewer.tsx` |
| M9 | **Compose 无 CC/BCC 和附件功能** | 添加 CC/BCC 折叠输入区域 + 文件附件上传/管理 | `ComposeView.tsx` |
| M10 | **标签"+"按钮无动作** | 添加 `title="标签功能即将上线"` 提示 | `MailSidebar.tsx` |
| M11 | **邮件详情缓存永不过期** | 缓存添加 5 分钟 TTL，过期后重新请求；导出 `invalidateEmailCache` 方法 | `hooks/useEmailDetail.ts` |
| M12 | **`<html lang="en">` 但内容全中文** | 修正为 `lang="zh-CN"` | `app/layout.tsx` |
| M13 | **OAuth 拒绝授权无用户反馈** | 拒绝时先显示"您拒绝了本次授权"确认页面，含"重新考虑"和"回到夜空"按钮 | `oauth/consent/page.tsx` |
| M14 | **导航用 `<a>` 而非 `<Link>`** | SiteNav 导航链接替换为 Next.js `<Link>` | `SiteNav.tsx` |

## 🔵 低 (Low) — 部分已修复

| # | 问题 | 修复方案 | 修改文件 |
|---|------|---------|---------|
| L1 | `text-bone/30` 等低透明度文字对比度约 3.5:1 | 添加全局 `focus-visible` 环形补光 + 语义色 badge 增加底色 | `globals.css` |
| L2 | 滚动条仅 WebKit 适配，Firefox 用户看到默认白色滚动条 | 添加 `scrollbar-width: thin; scrollbar-color` 全局 Firefox 适配 | `globals.css` |
| L3 | 无 Skip-to-Content 链接，键盘用户每次需穿过导航栏 | 添加 `<a class="skip-to-content">` + `#main-content` 锚点 | `layout.tsx`, `globals.css` |
| L4 | Canvas 动画未尊重 `prefers-reduced-motion` | StarField 检测 `prefers-reduced-motion` 渲染静态星图；Nebula 直接跳过 WebGL | `StarField.tsx`, `Nebula.tsx` |
| L5 | Logo SVG 无 aria-label，屏幕阅读器无法识别 | 所有 Logo SVG 添加 `aria-label="StarlightMail 星标"` | `SiteNav.tsx`, `MailTopbar.tsx` |
| L6 | `will-change: transform` + `backdrop-filter: blur()` 在低端设备 GPU 占用过高 | 添加 `@media (prefers-reduced-motion: reduce), (update: slow)` 降级为纯色背景 | `globals.css` |
| L7 | 倒计时组件无 `aria-live` | （无倒计时组件，跳过） | — |
| L8 | 全部文案硬编码，无 i18n 基础设施 | （超出当前修复范围，跳过） | — |
| L9 | 多处交互元素无 focus-visible 样式 | 添加全局 `:focus-visible` 轮廓 + 按钮、侧边栏专属 focus-visible 样式 | `globals.css`, `MailSidebar.tsx` |
| L10 | 移动端底部导航触控目标偏小 | 底部导航栏增高至 `h-16`，按钮添加 `min-w-[44px] min-h-[44px]` | `Mailbox.tsx` |

---

## 验证结果

- ✅ 前端 `next build` 成功通过（无类型错误、无编译错误）
- ✅ 后端 `pytest apps/ -v` 全部 74 通过、1 跳过（无失败）
- 新增文件：`app/components/ErrorBoundary.tsx`
