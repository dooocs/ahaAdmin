import test from 'node:test'
import assert from 'node:assert/strict'
import { readAdminRoute, adminHref } from '../src/lib/adminRoute.ts'

test('the unified console preserves valid tabs and discards foreign redirect or OAuth parameters', () => {
  assert.equal(adminHref(readAdminRoute('?tab=daily-break&access_token=fixture')), '/?tab=daily-break')
  assert.equal(adminHref(readAdminRoute('?tab=https://example.org/')), '/?tab=ops-center')
  assert.equal(adminHref(readAdminRoute('?tab=octp-logs&date=2026-12-09&run=run-1')), '/?tab=octp-logs&date=2026-12-09&run=run-1')
})
