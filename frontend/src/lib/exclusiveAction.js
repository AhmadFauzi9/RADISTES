// Prevent two invocations in the same event turn from starting the same action.
export function createExclusiveAction() {
  let running = false;
  return async action => {
    if (running) return false;
    running = true;
    try {
      await action();
      return true;
    } finally {
      running = false;
    }
  };
}
