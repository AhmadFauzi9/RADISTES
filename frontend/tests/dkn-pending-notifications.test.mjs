import test from "node:test";
import assert from "node:assert/strict";
import { subscribeDKNOperations } from "../src/lib/dknPendingOperation.mjs";

test("pemberitahuan tab lain hanya memuat ulang proses milik akun yang sama", (t) => {
  const previous = globalThis.BroadcastChannel;
  t.after(() => {
    globalThis.BroadcastChannel = previous;
  });
  let instance;
  globalThis.BroadcastChannel = class {
    constructor(name) {
      assert.equal(name, "radister-dkn-pending-v1");
      instance = this;
    }
    close() {
      this.closed = true;
    }
  };
  let calls = 0;
  const unsubscribe = subscribeDKNOperations(42, () => calls++);
  instance.onmessage({ data: { accountId: "99", sourceId: "tab-lain" } });
  instance.onmessage({ data: { accountId: "42", sourceId: "tab-lain" } });
  assert.equal(calls, 1);
  unsubscribe();
  assert.equal(instance.closed, true);
});
