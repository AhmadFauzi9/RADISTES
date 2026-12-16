import test from 'node:test';
import assert from 'node:assert/strict';
import { isAdminRole, canPermanentlyDeleteTeacher } from '../src/lib/roles.mjs';

test('Admin dan Superadmin mempunyai akses administratif; hapus permanen hanya Superadmin', () => {
  for (const role of ['superadmin', 'admin', 'walikelas', 'gurumapel', undefined]) {
    assert.equal(isAdminRole(role), ['admin', 'superadmin'].includes(role));
    assert.equal(canPermanentlyDeleteTeacher({ role }), role === 'superadmin');
  }
  assert.equal(canPermanentlyDeleteTeacher(null), false);
});
