// Serializes writes from the two master sections in one mounted page.
export function createMasterMutationGate() {
  let active = false;
  let uncertain = false;
  return {
    begin() {
      if (active || uncertain) return false;
      active = true;
      return true;
    },
    end() { active = false; },
    markUncertain() { uncertain = true; },
    clearUncertain() { uncertain = false; },
  };
}
