import test from "node:test";
import assert from "node:assert/strict";
import { subscribeGradeOperations } from "../src/lib/gradePendingOperation.mjs";

test("pembaruan tab hanya memuat ulang proses untuk akun yang sama", (t) => {
  const old = globalThis.BroadcastChannel;
  let channel;
  class FakeChannel {
    constructor(name) {
      this.name = name;
      channel = this;
    }
    close() {
      this.closed = true;
    }
  }
  globalThis.BroadcastChannel = FakeChannel;
  t.after(() => {
    globalThis.BroadcastChannel = old;
  });
  let changes = 0;
  const unsubscribe = subscribeGradeOperations(12, () => {
    changes++;
  });
  assert.equal(channel.name, "radister-grade-pending-v1");
  channel.onmessage({ data: { accountId: "13", sourceId: "other" } });
  assert.equal(changes, 0);
  channel.onmessage({ data: { accountId: "12", sourceId: "other" } });
  assert.equal(changes, 1);
  unsubscribe();
  assert.equal(channel.closed, true);
});
