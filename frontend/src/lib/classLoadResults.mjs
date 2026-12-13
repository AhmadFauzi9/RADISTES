// A class is usable only when both its roster and ledger have loaded.
// Keep failures separate so an unavailable class cannot look like an empty one.
export async function loadClassResults(classes, loadRoster, loadLedger) {
  const results = await Promise.all(classes.map(async item => {
    try {
      const [roster, ledger] = await Promise.all([loadRoster(item), loadLedger(item)]);
      return { item, roster, ledger, ok: true };
    } catch (error) {
      return { item, error, ok: false };
    }
  }));
  return {
    available: results.filter(result => result.ok),
    unavailable: results.filter(result => !result.ok),
  };
}

export function isCurrentClassLoad(signal, requestedScope, activeScope) {
  return !signal.aborted && requestedScope === activeScope;
}
