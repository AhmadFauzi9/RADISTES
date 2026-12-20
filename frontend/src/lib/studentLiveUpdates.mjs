// One request at a time. Background tabs pause polling; focus/online resumes
// immediately. Cleanup prevents responses from a previous account/period.
export function watchStudentUpdates({ read, onData, onError, events = globalThis.window, page = globalThis.document, interval = 3000 }) {
  const controller = new AbortController();
  let timer, busy = false, queued = false;
  async function refresh() {
    clearTimeout(timer);
    if (controller.signal.aborted) return;
    if (busy) { queued = true; return; }
    if (page?.visibilityState === 'hidden') { timer = setTimeout(refresh, interval); return; }
    busy = true;
    try {
      const result = await read(controller.signal);
      if (!controller.signal.aborted) onData(result);
    } catch (error) {
      if (!controller.signal.aborted) onError(error);
    } finally {
      busy = false;
      if (!controller.signal.aborted) {
        if (queued) { queued = false; queueMicrotask(refresh); }
        else timer = setTimeout(refresh, interval);
      }
    }
  }
  events?.addEventListener('focus', refresh);
  events?.addEventListener('online', refresh);
  page?.addEventListener('visibilitychange', refresh);
  refresh();
  return { refresh, stop() {
    controller.abort(); clearTimeout(timer);
    events?.removeEventListener('focus', refresh);
    events?.removeEventListener('online', refresh);
    page?.removeEventListener('visibilitychange', refresh);
  } };
}
