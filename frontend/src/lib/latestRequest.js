// A later request supersedes every earlier response for the same view.
export function createLatestRequest() {
  let generation = 0;
  return {
    start() {
      const current = ++generation;
      return () => generation === current;
    },
    invalidate() { generation++; },
  };
}
