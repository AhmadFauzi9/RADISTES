export function newOperationKey() {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
}

// A retry uses the same operation identity and unchanged request payload.
export async function retryUncertainOperation(action, key) {
  try {
    return await action(key);
  } catch (error) {
    if (error?.name === 'AbortError' || (error?.status && error.status !== 408 && error.status < 500)) throw error;
    return action(key);
  }
}
