// Use one request gate for every read that can update the same recovery panel.
// Stale failures are ignored just like stale successful responses.
export async function readLatestRecovery(requests, read, apply, reject) {
  const isCurrent = requests.start();
  try {
    const result = await read();
    if (!isCurrent()) return false;
    apply(result);
    return true;
  } catch (error) {
    if (isCurrent()) reject(error);
    return false;
  }
}
