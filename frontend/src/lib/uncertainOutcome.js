export function isUncertainOutcome(error) {
  return !error?.status || error.status === 408 || error.status >= 500;
}
