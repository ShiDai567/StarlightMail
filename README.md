<div align="center">
  <h1 align="center">StarlightMail</h1>

  <p align="center">
    <b>企业级多域名邮箱平台</b><br/>
    集多域名 Webmail、自建 OAuth2 认证中心与官方主页于一体的综合性邮件服务解决方案。
  </p>

  <p align="center">
    <a href="#功能特性">功能特性</a>
    ·
    <a href="#技术栈">技术栈</a>
    ·
    <a href="#项目架构">项目架构</a>
    ·
    <a href="#快速开始">快速开始</a>
    ·
    <a href="#oauth2-第三方接入指南">OAuth2 指南</a>
  </p>

  <img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="MIT License" />
  <img src="https://img.shields.io/badge/Node-20+-green.svg" alt="Node 20+" />
  <img src="https://img.shields.io/badge/Python-3.12+-blue.svg" alt="Python 3.12+" />
</div>

---

## 功能特性

### 多域名 Webmail 客户端
- **智能域名选择**：登录页提供下拉菜单，用户可自由切换绑定的邮箱域（如 example.com、starlightmail.com）。
- **完整的邮件收发**：基于 IMAP / SMTP 协议，支持邮件列表浏览、详情阅读、发送新邮件及附件处理。
- **会话安全与连接池**：后端对不同域名的邮件服务器进行动态路由，内置连接池复用机制，保障高并发与低延迟。

### 自建 OAuth2 Provider
- **标准 OAuth2.0 授权码模式**：支持第三方应用接入，完整实现 Authorize / Token / UserInfo 端点。
- **Access / Refresh Token 双令牌体系**：Access Token 短期有效，Refresh Token 用于静默续期。
- **应用注册与权限控制**：支持多应用注册，精细化 Scope 权限管理（profile、email、read:mail 等）。

### 官方主页
- **现代化 Glassmorphism 视觉系统**：基于 Tailwind CSS 设计，融合毛玻璃效果、精致微交互与严谨的栅格系统。
- **自适应多终端**：通过响应式布局，完美适配桌面、平板及移动端。
- **产品展示与开发者文档入口**：提供项目介绍、功能特性展示及开发者接入引导。

---

## 技术栈

### 前端
- [Next.js 15+](https://nextjs.org/) (App Router) - React 服务端渲染框架
- [TypeScript](https://www.typescriptlang.org/) - 全链路类型安全
- [Tailwind CSS](https://tailwindcss.com/) - 原子化样式引擎
- [Lucide React](https://lucide.dev/) - 现代化图标库

### 后端
- [Django 5+](https://www.djangoproject.com/) - 高稳定性 Python Web 框架
- [Django REST Framework](https://www.django-rest-framework.org/) - RESTful API 构建
- [PostgreSQL](https://www.postgresql.org/) - 关系型数据持久化
- [Celery + Redis](https://docs.celeryq.dev/) - 异步任务与缓存

---

## 项目架构

```
StarlightMail/
├── .gitignore                    # 根级忽略规则
├── README.md                     # 项目说明文档
│
├── frontend/                     # 前端应用 (Next.js + TypeScript)
│   ├── .env.development          # 开发环境变量
│   ├── .env.production           # 生产环境变量
│   ├── .env.example              # 环境变量模板
│   ├── public/                   # 静态资源
│   ├── app/                      # Next.js App Router
│   │   ├── (landing)/            # 官方主页路由组
│   │   ├── auth/                 # 登录页
│   │   ├── oauth/                # 授权确认页
│   │   ├── webmail/              # 邮箱客户端
│   │   ├── layout.tsx            # 根布局
│   │   └── globals.css           # 全局样式 & CSS 变量
│   ├── components/               # 公共组件
│   │   ├── ui/                   # 基础 UI 组件
│   │   └── layout/               # 布局组件
│   ├── hooks/                    # 自定义 React Hooks
│   ├── lib/                      # 工具函数 & API 封装
│   │   └── api.ts                # 基于 fetch 的 API 客户端
│   ├── styles/                   # 样式文件
│   ├── types/                    # TypeScript 类型声明
│   ├── tailwind.config.ts         # Tailwind 主题扩展配置
│   └── package.json              # Node 依赖
│
└── backend/                      # 后端应用 (Django)
    ├── .env.example              # 环境变量模板
    ├── requirements.txt          # Python 依赖清单
    ├── core/                     # 核心全局配置
    │   ├── settings.py           # 主配置文件
    │   ├── urls.py               # 根路由
    │   └── wsgi.py               # WSGI 入口
    ├── apps/
    │   ├── accounts/             # 用户账户模块
    │   ├── mail_service/         # 邮件收发服务
    │   │   ├── services.py       # SMTP / IMAP 核心逻辑
    │   │   └── urls.py           # 模块路由
    │   └── oauth2/               # OAuth2 Provider
    │       ├── views.py          # Authorize / Token / UserInfo
    │       └── urls.py           # 模块路由
    └── manage.py                 # Django CLI
```

---

## 快速开始

### 前置条件
- Node.js >= 20
- Python >= 3.12
- PostgreSQL >= 14
- Redis >= 7

### 1. 克隆项目

```bash
git clone https://github.com/your-org/StarlightMail.git
cd StarlightMail
```

### 2. 后端环境配置

```bash
cd backend

# 创建虚拟环境
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate

# 安装依赖
pip install -r requirements.txt

# 复制环境变量模板
cp .env.example .env
# 编辑 .env 配置数据库连接、密钥等

# 数据库迁移 & 创建超管
python manage.py migrate
python manage.py createsuperuser

# 启动开发服务器
python manage.py runserver 0.0.0.0:8000
```

### 3. 前端环境配置

```bash
cd ../frontend

# 安装依赖 (建议使用 pnpm)
pnpm install

# 启动开发服务器 (加载 .env.development)
pnpm dev
```

浏览器访问 http://localhost:3000 即可看到应用。

---

## OAuth2 第三方接入指南

StarlightMail 实现了标准的 OAuth2.0 授权码模式。第三方应用可通过以下步骤接入：

### 步骤 1：注册应用

联系 StarlightMail 管理员或访问开发者控制台注册您的应用：

- 获取 client_id
- 获取 client_secret
- 配置 redirect_uri

### 步骤 2：引导用户授权

跳转至授权端点：

```
GET http://localhost:8000/oauth/authorize
  ?response_type=code
  &client_id=<YOUR_CLIENT_ID>
  &redirect_uri=<YOUR_REDIRECT_URI>
  &scope=profile email
  &state=<RANDOM_STATE>
```

用户登录并点击授权后，将被重定向至：

```
<YOUR_REDIRECT_URI>?code=<AUTHORIZATION_CODE>&state=<RANDOM_STATE>
```

### 步骤 3：交换 Token

使用 authorization_code 换取 access_token：

```bash
curl -X POST http://localhost:8000/oauth/token \
  -H "Content-Type: application/json" \
  -d '{
    "grant_type": "authorization_code",
    "code": "<AUTHORIZATION_CODE>",
    "client_id": "<YOUR_CLIENT_ID>",
    "client_secret": "<YOUR_CLIENT_SECRET>",
    "redirect_uri": "<YOUR_REDIRECT_URI>"
  }'
```

响应示例：

```json
{
  "access_token": "<ACCESS_TOKEN>",
  "token_type": "Bearer",
  "expires_in": 3600,
  "refresh_token": "<REFRESH_TOKEN>",
  "scope": "profile email"
}
```

### 步骤 4：获取用户信息

```bash
curl -H "Authorization: Bearer <ACCESS_TOKEN>" \
  http://localhost:8000/oauth/userinfo
```

### 支持 Scope 说明

| Scope | 说明 |
|-------|------|
| profile | 用户基本信息（名称、头像） |
| email | 主邮箱地址 |
| read:mail | 读取邮件列表和详情 |
| write:mail | 代表用户发送邮件 |

---

## 环境变量说明

### 前端 .env.*

| 变量 | 说明 | 默认值 |
|------|------|--------|
| NEXT_PUBLIC_API_BASE_URL | 后端 API 基地址 | http://localhost:8000/api/v1 |
| NEXT_PUBLIC_OAUTH_BASE_URL | OAuth 服务基地址 | http://localhost:8000/oauth |
| NEXT_PUBLIC_APP_URL | 前端自身域名 | http://localhost:3000 |

### 后端 .env

| 变量 | 说明 | 默认值 |
|------|------|--------|
| SECRET_KEY | Django 安全密钥 | (必填) |
| DEBUG | 调试模式 | True |
| DB_NAME/USER/PASSWORD | PostgreSQL 连接信息 | (必填) |
| REDIS_URL | Redis 连接地址 | (必填) |

---

## 贡献指南

1. Fork 本仓库
2. 创建特性分支：git checkout -b feat/your-feature
3. 提交变更：git commit -am 'Add some feature'
4. 推送分支：git push origin feat/your-feature
5. 提交 Pull Request

---

## 许可证

本项目基于 MIT License 开放源代码。

---

<div align="center">
  <sub>Designed & Built with care by the StarlightMail Team.</sub>
</div>
