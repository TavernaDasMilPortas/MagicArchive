/**
 * Hydrates UI state from Core persistence on iframe open/reload or Core restart,
 * reconciling expired pending interactions deterministically.
 */
export function createSessionRecovery({ store, audit, now = () => Date.now() } = {}) {
  function hydrateProjectSession(projectId, { missionId = null, limit = 100 } = {}) {
    const items = store.list(projectId, { missionId, limit });
    const active = [];
    const awaitingLocalAuthorization = [];
    const recentDecided = [];
    let expiredCount = 0;

    for (const item of items) {
      if (item.derivedExpired) {
        const persisted = store.saveUpdate({ ...item, state: 'expired' });
        audit.append({
          projectId: persisted.projectId,
          interactionId: persisted.interactionId,
          eventType: 'interaction.expired',
          actorKind: 'system',
          payload: { expiredAt: persisted.expiresAt }
        });
        expiredCount++;
        recentDecided.push(persisted);
        continue;
      }

      if (item.state === 'pending') {
        active.push(item);
      } else if (item.state === 'awaiting_local_authorization') {
        awaitingLocalAuthorization.push(item);
      } else {
        if (item.state === 'expired') expiredCount++;
        recentDecided.push(item);
      }
    }

    return {
      projectId,
      missionId,
      hydratedAt: new Date(now()).toISOString(),
      active,
      awaitingLocalAuthorization,
      recentDecided: recentDecided.slice(0, 30),
      expiredCount
    };
  }

  return { hydrateProjectSession };
}
