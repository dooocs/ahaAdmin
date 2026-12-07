# `admin-ops` Standalone Supabase Edge Function

安全代理 `ahaAdmin` 对 `dooocs/octopus`、`dooocs/ahaIndexSync`、`dooocs/ahaIndex2` 三个仓库的 GitHub Actions 查询、白名单触发与取消操作，并记录审计日志到 `public.admin_audit_logs`。

## 部署步骤（阿里云 Supabase）

### 1. 执行数据库迁移

在阿里云 Supabase SQL Editor 或 psql 中执行：

- `supabase/migrations/20261207_admin_ops_audit.sql`

> 若管理员 Supabase User UUID 与脚本中的默认值不同，请先替换为你的实际 UUID。

### 2. 创建最小权限 GitHub Fine-grained PAT

在 GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens 创建新 Token：

- **Repository access**：仅选 3 个仓库
  - `dooocs/octopus`
  - `dooocs/ahaIndexSync`
  - `dooocs/ahaIndex2`
- **Repository permissions**：
  - `Actions`: **Read and write**
  - `Metadata`: **Read-only**（自动附带）

### 3. 配置 Edge Function Secrets

在阿里云 Supabase 函数环境变量中配置以下 Secrets（`SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` 由平台默认注入）：

| Secret 名 | 示例值 | 说明 |
|---|---|---|
| `GH_OPS_PAT` | `github_pat_...` | 上一步创建的最小权限 PAT |
| `ADMIN_OPS_ALLOWED_USER_IDS` | `<你的 Supabase Auth UUID>` | 仅允许你的 GitHub OAuth 账号 UUID |
| `ADMIN_OPS_ALLOWED_EMAIL` | `szqsunny@outlook.com` | 额外核验 GoTrue 邮箱（留空或 `*` 则仅校验 UUID） |
| `ADMIN_OPS_ALLOWED_ORIGINS` | `https://admin.amazingindex.com,http://localhost:3000` | 允许调用的前端来源 |

### 4. 部署独立函数 `admin-ops`

```bash
supabase functions deploy admin-ops --no-verify-jwt
```

> 说明：`--no-verify-jwt` 与 `ahaIndex2` 现有函数一致；函数内部每次请求都会携带前端 Bearer Token 实时向 GoTrue `/auth/v1/user` 校验真实身份、封禁状态、UUID 与邮箱。
