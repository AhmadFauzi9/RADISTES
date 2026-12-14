import test from "node:test";
import assert from "node:assert/strict";
import {
  readPendingMasterOperation,
  writePendingMasterOperation,
  clearPendingMasterOperation,
} from "../src/lib/masterPendingOperation.mjs";

test("identitas proses disimpan terpisah untuk setiap akun dan bisa dipulihkan", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  const op = {
    key: "0123456789abcdef0123456789abcdef",
    kind: "class-add",
    args: ["2026/2027", "7A"],
  };
  writePendingMasterOperation(storage, 1, op);
  assert.deepEqual(readPendingMasterOperation(storage, 1), op);
  assert.equal(readPendingMasterOperation(storage, 2), null);
  clearPendingMasterOperation(storage, 1);
  assert.equal(readPendingMasterOperation(storage, 1), null);
});

test("catatan rusak atau parameter proses yang berubah ditolak", () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  const invalid = {
    key: "0123456789abcdef0123456789abcdef",
    kind: "class-delete",
    args: ["../../lain"],
  };
  assert.throws(() => writePendingMasterOperation(storage, 1, invalid));
  values.set("radister_master_pending_v1:1", JSON.stringify(invalid));
  assert.throws(() => readPendingMasterOperation(storage, 1));
});
