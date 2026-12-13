import test from 'node:test';
import assert from 'node:assert/strict';
import { createMasterMutationGate } from '../src/lib/masterMutationGate.js';

test('perubahan kelas dan tahun tidak dapat dimulai bersamaan', () => {
  const gate = createMasterMutationGate();
  assert.equal(gate.begin(), true);
  assert.equal(gate.begin(), false);
  gate.end();
  assert.equal(gate.begin(), true);
});

test('hasil belum pasti tetap menahan perubahan sesudah permintaan selesai', () => {
  const gate = createMasterMutationGate();
  assert.equal(gate.begin(), true);
  gate.markUncertain();
  gate.end();
  assert.equal(gate.begin(), false);
  assert.equal(createMasterMutationGate().begin(), true);
});

test('setelah hasil dipastikan, operasi baru dapat dimulai tanpa membuka kunci operasi aktif', () => {
  const gate = createMasterMutationGate();
  assert.equal(gate.begin(), true);
  gate.markUncertain();
  gate.clearUncertain();
  assert.equal(gate.begin(), false);
  gate.end();
  assert.equal(gate.begin(), true);
});
