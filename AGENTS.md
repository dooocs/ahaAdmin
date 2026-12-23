# ahaAdmin Agent Guide

This guide applies to `ahaAdmin` (Vue 3 + Vite + Tailwind CSS 4 + Vercel
Serverless `/api/admin-ops`), the single-owner operations console for
AmazingIndex.

## UI Freeze & Operational Minimalism

- `ahaAdmin` has exactly **one** authorized administrator
  (`szqsunny@outlook.com`).
- **UI Freeze Policy**: Do NOT propose or open pull requests for purely
  cosmetic, layout, sidebar, or navigation redesigns. Only modify `ahaAdmin`
  when required to support an upstream data contract change, security fix, or
  essential workflow control across `octopus`, `ahaIndexSync`, or `ahaIndex2`.

## Security & Authorization Contract

- Every `/api/admin-ops` request (`api/admin-ops.ts`) must verify the caller's
  live Supabase GoTrue session (`/auth/v1/user`), pinned admin UUID, and
  verified email `szqsunny@outlook.com`. Never trust client-supplied email,
  localStorage flags, or hidden UI elements.
- Frontend code (`src/`) may only read `VITE_AHA_ALIYUN_SUPABASE_URL`,
  `VITE_AHA_ALIYUN_SUPABASE_PUBLISHABLE_KEY`, and
  `VITE_AHA_ALIYUN_ADMIN_USER_IDS`.
- Keep `GH_OPS_PAT` and any service-role credentials strictly server-side
  (never prefixed with `VITE_`). Only allowlisted GitHub Actions workflows in
  `dooocs/octopus`, `dooocs/ahaIndexSync`, and `dooocs/ahaIndex2` may be
  dispatched.

## Verification

Run from the `ahaAdmin` root before opening a PR:

```bash
node --experimental-strip-types --test tests/*.test.ts
npm run build
```
