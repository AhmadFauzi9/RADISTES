// Track server mutations through response processing so logout can wait for them.
const pending = new Set();
const foreground = new Set();
const listeners = new Set();
const notify = () => listeners.forEach(listener => listener());

export function subscribePendingMutations(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function foregroundMutationCount() { return foreground.size; }

export async function trackMutation(action, { background = false } = {}) {
  let release;
  const done = new Promise(resolve => { release = resolve; });
  pending.add(done);
  if (!background) { foreground.add(done); notify(); }
  try {
    return await action();
  } finally {
    pending.delete(done);
    if (foreground.delete(done)) notify();
    release();
  }
}

export async function waitForPendingMutations() {
  while (pending.size) await Promise.all([...pending]);
}
