// A document leaving the browser must not start another mutation or automatic
// retry. Abort reaches the server only while the transport is still connected;
// committed results must be checked through the existing operation records.
export function createMutationLifecycle(events) {
  let leaving = false;
  const active = new Set();
  const abortError = () => new DOMException('Halaman ditutup saat permintaan berlangsung. Periksa hasil proses sebelum mengulangi.', 'AbortError');
  const leave = () => {
    leaving = true;
    for (const controller of active) controller.abort(abortError());
  };
  const enter = () => { leaving = false; };
  events?.addEventListener?.('pagehide', leave);
  events?.addEventListener?.('pageshow', enter);
  return {
    async run(signal, action) {
      if (leaving) throw abortError();
      const controller = new AbortController();
      const cancel = () => controller.abort(signal.reason);
      if (signal?.aborted) cancel();
      else signal?.addEventListener('abort', cancel, {once:true});
      active.add(controller);
      try {
        if (controller.signal.aborted) throw controller.signal.reason;
        return await action(controller.signal);
      } finally {
        active.delete(controller);
        signal?.removeEventListener('abort', cancel);
      }
    },
    dispose() {
      leave();
      events?.removeEventListener?.('pagehide', leave);
      events?.removeEventListener?.('pageshow', enter);
    },
  };
}

let lifecycle;
export function withMutationRequest(signal, action) {
  lifecycle ??= createMutationLifecycle(typeof window !== 'undefined' ? window : undefined);
  return lifecycle.run(signal, action);
}
