# ahaAdmin

AmazingIndex 统一后台控制台（Vue 3 + Vite + Tailwind CSS 4 + Vercel Serverless Function），收敛以下能力：

- **游客总览**：按业务或阶段查看近七天工作流和公开归档，当天可查看已上线动态。只有站主可以进入管理工作区。
- **运维中心**：今日数据健康快照、三仓（`dooocs/octopus`、`dooocs/ahaIndexSync`、`dooocs/ahaIndex2`）GitHub Actions 实时状态查询、白名单一键触发与取消。
- **采集管理 (Octopus)**：采集源配置、原始采集观测、采集运行与日志、加工流程监控。
- **日报管理 (Daily)**：日报订阅、内容流水线（含 `item_enrichments` 增厚与 `daily_archives` 归档核验）、AI 质检、Prompt 与排序规则配置。
- **动态与数据**：`proc_feed_posts` 动态流查看、每日爆点分析。

站主登录后可在「展示 → Google 搜索表现」按页面查看昨日曝光、点击和近 28 天结论。页面使用现有 Supabase 登录，调用只读函数 `gsc_owner_page_report`。搜索数据的迁移、采集和 Google 服务账号由 ahaIndexSync 管理。[采集配置](https://github.com/dooocs/ahaIndexSync/pull/52)

## 本地开发

```bash
npm install
npm run dev
```

前端构建环境变量参考 `.env.example`：

- `VITE_AHA_ALIYUN_SUPABASE_URL`
- `VITE_AHA_ALIYUN_SUPABASE_PUBLISHABLE_KEY`
- `VITE_AHA_ALIYUN_ADMIN_USER_IDS`

## Vercel 运维代理 `/api/admin-ops` 配置

`/api/admin-ops`（[api/admin-ops.ts](api/admin-ops.ts)）随 `ahaAdmin` 在 Vercel 自动部署，无需占用阿里云 Supabase Edge Function 槽位。每次请求都会通过 GoTrue `/auth/v1/user` 实时校验管理员 UUID 与已验证邮箱（`szqsunny@outlook.com`）。

### 1. 在 GitHub 创建最小权限 Fine-grained PAT

GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens：

- **Repository access**：仅选 3 个仓库
  - `dooocs/octopus`
  - `dooocs/ahaIndexSync`
  - `dooocs/ahaIndex2`
- **Repository permissions**：
  - `Actions`: **Read and write**
  - `Metadata`: **Read-only**（自动附带）

### 2. 在 Vercel 项目环境变量中配置

前端已有的 `VITE_AHA_ALIYUN_SUPABASE_URL`、`VITE_AHA_ALIYUN_SUPABASE_PUBLISHABLE_KEY`、`VITE_AHA_ALIYUN_ADMIN_USER_IDS` 会自动复用，仅需补充服务端环境变量（**不要**加 `VITE_` 前缀）：

| 变量名 | 必填 | 说明 |
|---|---|---|
| `GH_OPS_PAT` | 必填 | 上一步创建的最小权限 GitHub Fine-grained PAT |
| `ADMIN_OPS_ALLOWED_ORIGINS` | 可选 | 默认放行 `https://admin.amazingindex.com`、`localhost:3000` 及当前 Vercel 部署域名 |

## 验证命令

```bash
node --experimental-strip-types --test tests/*.test.ts
npm run build
```
