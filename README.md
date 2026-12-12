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
    <a href="#docker-部署">Docker 部署</a>
    ·
    <a href="#oauth2-第三方接入指南">OAuth2 指南</a>
  </p>

  <img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="MIT License" />
  <img src="https://img.shields.io/badge/Node-20+-green.svg" alt="Node 20+" />
  <img src="https://img.shields.io/badge/Python-3.12+-blue.svg" alt="Python 3.12+" />
  <img src="https://img.shields.io/badge/Docker-Ready-blue.svg" alt="Docker Ready" />
</div>

<p align="center">
  <img src="doc/img/cover.png" alt="StarlightMail — 一封慢慢读的信 · 星空首屏预览" width="100%" style="border-radius:16px; max-width:960px; box-shadow:0 20px 60px rgba(0,0,0,0.45);" />
  <br/>
  <sub>首屏预览 — “一封慢慢读的信。” · 深邃星空 · 流体玻璃 · 慢投递</sub>
</p>

---

## 功能特性

### 多域名 Webmail 客户端
- **智能域名选择**：登录页提供下拉菜单，用户可自由切换绑定的邮箱域（如 example.com、starlightmail.com）。
- **完整的邮件收发**：基于 IMAP / SMTP 协议，支持邮件列表浏览、详情阅读、发送新邮件及附件处理。
- **会话安全与连接池**：后端对不同域名的邮件服务器进行动态路由，内置连接池复用机制，保障高并发与低延迟。

### 自建 OAuth2 Provider
- **标准 OAuth2.0 授权码模式**：支持第三方应用接入，完整实现 Authorize / Token / UserInfo 端点。
- **数据库持久化存储**：Token 和授权码存储在 PostgreSQL 数据库中，支持分布式部署。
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

### DevOps
- [Docker](https://www.docker.com/) - 容器化部署
- [Docker Compose](https://docs.docker.com/compose/) - 多容器编排
- [Nginx](https://nginx.org/) - 反向代理与负载均衡

---

## 项目架构

```
StarlightMail/
├── .gitignore                    # 根级忽略规则
├── README.md                     # 项目说明文档
├── docker-compose.yml            # Docker 单镜像发布部署编排
├── docker/docker-compose.dev.yml # Docker 本地开发编排
│
├── frontend/                     # 前端应用 (Next.js + TypeScript)
│   ├── .env.development          # 开发环境变量
│   ├── .env.production           # 生产环境变量
│   ├── .env.example              # 环境变量模板
│   ├── Dockerfile                # 前端容器配置
│   ├── .dockerignore             # Docker 忽略规则
│   ├── app/                      # Next.js App Router
│   │   ├── auth/                 # 登录页
│   │   ├── oauth/                # 授权确认页
│   │   ├── webmail/              # 邮箱客户端
│   │   ├── layout.tsx            # 根布局
│   │   └── globals.css           # 全局样式 & CSS 变量
│   ├── components/               # 公共组件
│   │   ├── ui/                   # 基础 UI 组件 (Button, Input, Card, Toast)
│   │   └── layout/               # 布局组件
│   ├── hooks/                    # 自定义 React Hooks (useAuth)
│   ├── lib/                      # 工具函数 & API 封装
│   │   ├── api.ts                # 基于 fetch 的 API 客户端
│   │   └── utils.ts              # 工具函数
│   ├── types/                    # TypeScript 类型声明
│   └── package.json              # Node 依赖
│
├── backend/                      # 后端应用 (Django)
│   ├── .env.example              # 环境变量模板
│   ├── Dockerfile                # 后端容器配置
│   ├── .dockerignore             # Docker 忽略规则
│   ├── requirements.txt          # Python 依赖清单
│   ├── core/                     # 核心全局配置
│   │   ├── settings.py           # 主配置文件
│   │   ├── urls.py               # 根路由
│   │   ├── wsgi.py               # WSGI 入口
│   │   └── config_loader.py      # YAML 配置加载器
│   ├── data/                     # 业务配置
│   │   └── config.yaml           # 数据库/Redis/OAuth2/邮件域名配置
│   ├── apps/
│   │   ├── accounts/             # 用户账户模块
│   │   │   ├── models.py         # User + UserSession 模型
│   │   │   └── views.py          # 登录认证端点
│   │   ├── mail/                 # 邮件服务模块
│   │   │   ├── models.py         # 邮件数据模型
│   │   │   ├── services.py       # SMTP / IMAP 核心逻辑
│   │   │   └── views.py          # 邮件 API 端点
│   │   └── oauth2/               # OAuth2 Provider
│   │       ├── models.py         # OAuth2 数据模型
│   │       ├── views.py          # Authorize / Token / UserInfo
│   │       ├── authentication.py # DRF OAuth2 认证类
│   │       └── urls.py           # 模块路由
│   └── manage.py                 # Django CLI
│
└── nginx/                        # Nginx 配置
    ├── nginx.conf                # 反向代理配置
    └── ssl/                      # SSL 证书目录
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

# 数据库迁移 & 初始化管理员账号
python manage.py migrate
python manage.py init_admin_users

# 启动开发服务器
python manage.py runserver 0.0.0.0:8000
```

### 3. 前端环境配置

```bash
cd ../frontend

# 安装依赖
npm install

# 启动开发服务器 (加载 .env.development)
npm run dev
```

浏览器访问 http://localhost:3000 即可看到应用。

---

## Docker 部署

### 使用 Docker Compose 一键部署

```bash
# 克隆项目
git clone https://github.com/your-org/StarlightMail.git
cd StarlightMail

# 启动开发环境服务
docker compose -f docker/docker-compose.dev.yml up -d --build

# 查看日志
docker compose -f docker/docker-compose.dev.yml logs -f

# 停止服务
docker compose -f docker/docker-compose.dev.yml down
```

### 服务组件

| 服务 | 端口 | 说明 |
|------|------|------|
| PostgreSQL | 5432 | 数据库 |
| Redis | 6379 | 缓存 |
| Backend | 8000 | Django API |
| Frontend | 3000 | Next.js 前端 |
| Nginx | 80/443 | 反向代理 |

### 环境变量配置

部署前请修改以下文件中的配置：

1. `docker/docker-compose.dev.yml` 和 `.env` 中的数据库密码及 SECRET_KEY
2. `backend/data/config.yaml` 中的邮件服务器配置
3. `frontend/.env.production` 中的 API 地址

### GitLab CI/CD 与 Pages

仓库根目录的 `.gitlab-ci.yml` 会在合并请求和分支提交中运行前端 TypeScript/Next.js 构建检查及后端 pytest。默认分支在前端检查通过后，会另外生成静态站点并发布到 GitLab Pages；GitLab 项目需启用 Pages，并使用支持 GitLab CI 的 Runner。

Pages 仅提供静态文件，不能运行 Django API、Next.js 服务端渲染或 `middleware.ts` 登录门禁。GitLab Pages 使用独立的纯前端演示构建：在 `frontend/` 下运行 `npm run build:demo` 可生成 `out/` 静态站点，演示登录不校验账号密码，邮箱操作使用浏览器内存中的示例数据，不连接后端。普通 `npm run build` 仍是常规应用构建，沿用真实 API 接入逻辑。CI 会在 Pages 构建时临时移开 middleware，并从 GitLab Pages URL 推导 `NEXT_BASE_PATH`，支持项目 Pages URL。

本地测试演示站点可运行 `cd frontend && npm run build:demo`，再使用任意静态文件服务器托管 `frontend/out/`。GitLab Pages 的演示登录表单可输入任意非空用户名和密码；所有演示写信、标星、已读和移动操作都只影响当前页面内存数据，刷新后恢复初始样例。演示构建中未实现的 API 请求会被统一拦截，不会访问后端。

默认分支的 Pages URL 可在 **Deploy > Pages** 中查看。

### 单镜像构建与版本发布

仓库根目录的 `Dockerfile` 会把 Next.js 前端、Django/Gunicorn 后端和 Nginx 打包进同一个镜像；PostgreSQL 与 Redis 仍作为外部服务运行。创建 `v主.次.修` 格式的 tag（例如 `v1.2.3`）并推送后，GitLab CI 会先运行前后端检查，再构建镜像并推送到项目的 Container Registry，标签为 `:$CI_COMMIT_TAG` 和 `:latest`；镜像推送成功后，CI 会在 GitLab 项目中创建同名 Release，包含镜像地址、部署步骤及 `docker-compose.yml`、`.env.example` 和配置 YAML 示例的下载链接。GitLab 项目需启用 Container Registry，GitLab Runner 需要启用 Docker-in-Docker 且允许 privileged 模式。

```bash
git tag v1.2.3
git push origin v1.2.3
```

本机构建镜像并使用根目录 `docker-compose.yml` 部署；先复制并编辑 `.env.example` 与 `backend/data/config.example.yaml`：

```bash
cp .env.example .env
cp backend/data/config.example.yaml config.yaml
# 在 .env 与 config.yaml 中填写密钥、数据库/Redis 凭据和邮件域名
docker build -t starlightmail:v1.2.3 .
docker compose up -d
```

应用从 `http://localhost` 提供服务，启动时自动执行 Django 数据库迁移。Compose 默认挂载根目录的 `config.yaml`；确保其数据库/Redis 凭据与 `.env` 相同，并配置邮件域名。媒体文件保存在 `media_files` 卷。拉取 GitLab 发布的镜像时，按 `.env.example` 设置 `STARLIGHT_IMAGE` 和 `STARLIGHT_TAG`，先执行 `docker login` 及 `docker compose pull`。生产环境 TLS 应由前置负载均衡器或反向代理提供，并传递 `X-Forwarded-Proto`。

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
| ALLOWED_HOSTS | 允许的主机名 | localhost,127.0.0.1 |
| CORS_ALLOWED_ORIGINS | CORS 允许的来源 | http://localhost:3000 |

### 后端 data/config.yaml

| 配置项 | 说明 |
|--------|------|
| database.* | PostgreSQL 连接配置 |
| redis.* | Redis 连接配置 |
| oauth2.* | Token 过期时间配置 |
| mail_domains.* | 邮件服务器域名配置 |
| admin_users.* | 管理员账号初始化配置（独立于邮箱用户体系） |

---

## 开发指南

### 前端开发

```bash
# 启动开发服务器
npm run dev

# 类型检查
npm run typecheck

# 构建生产版本
npm run build
```

### 后端开发

```bash
# 激活虚拟环境
source .venv/bin/activate

# 运行开发服务器
python manage.py runserver

# 运行测试
python manage.py test

# 创建数据库迁移
python manage.py makemigrations

# 应用数据库迁移
python manage.py migrate
```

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
