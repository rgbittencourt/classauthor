export function planningOnlyAfterKeyChange(planningOnlySession, hasOwnKey) {
  return Boolean(planningOnlySession) && !Boolean(hasOwnKey);
}

export function serverAiAvailable(serverConfigured, planningOnlySession) {
  return Boolean(serverConfigured) && !Boolean(planningOnlySession);
}
