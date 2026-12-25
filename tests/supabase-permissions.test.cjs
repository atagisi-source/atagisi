const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const migration = fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261227_staff_permissions_hardening.sql'), 'utf8');

test('staff state writes explicitly map personal finance collections and preserve unmapped fields', () => {
  assert.match(migration, /'partnerAccounts','cash','partnerExpenses','cash','partnerPayments','cash'/);
  assert.match(migration, /Preserve unknown top-level state fields from the database/);
  assert.match(migration, /if v_old_state \? v_key then v_state:=jsonb_set\(v_state,array\[v_key\],v_old_state->v_key,true\)/);
  assert.match(migration, /else v_state:=v_state-v_key/);
});

test('quick-only access appends sales and payments without rewriting prior records', () => {
  assert.match(migration, /'sales','sales,quick'/);
  assert.match(migration, /'payments','sales,quick,cash'/);
  assert.match(migration, /'returns','sales'/);
  assert.match(migration, /rehber_merge_quick_sales\(v_old_state->v_key,p_state->v_key,v_old_state->'items'\)/);
  assert.match(migration, /rehber_merge_append_only\(v_old_state->v_key,p_state->v_key\)/);
  assert.match(migration, /i\.item->>'id'=n\.item->>'itemId' and i\.item->>'status'='stock'/);
});

test('item sale access can change status only when a matching new sale or return exists', () => {
  assert.match(migration, /rehber_merge_item_sale_status\(/);
  assert.match(migration, /s\.item->>'itemId'=o\.item->>'id'/);
  assert.match(migration, /s\.item->>'id'=r\.item->>'saleId'/);
});

test('work order permission does not grant direct stock movement writes', () => {
  assert.match(migration, /'inventoryMovements','products'/);
  assert.doesNotMatch(migration, /'inventoryMovements','products,workorders'/);
});
