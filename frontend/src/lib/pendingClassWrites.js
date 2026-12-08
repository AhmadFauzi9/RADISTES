// Wait until every write that appeared during the wait has also settled.
export async function waitForPendingClassWrites(queues, prefix) {
  while (true) {
    const pending = queues.flatMap(queue => [...queue.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, promise]) => ({ queue, key, promise })));
    await Promise.all(pending.map(item => item.promise));
    const current = queues.flatMap(queue => [...queue.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, promise]) => ({ queue, key, promise })));
    if (current.every(item => pending.some(previous => previous.queue === item.queue && previous.key === item.key && previous.promise === item.promise))) return;
  }
}
