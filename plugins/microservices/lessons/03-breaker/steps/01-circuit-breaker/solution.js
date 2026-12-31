const isFailure = (error) => error.status === undefined || error.status >= 500;

export function createBreaker(call, { maxFailures, coolDownMs }) {
  let failures = 0;
  let openedAt = null;
  let trialRunning = false;

  const close = () => {
    failures = 0;
    openedAt = null;
  };

  return async (...args) => {
    const isTrial = openedAt !== null;
    if (isTrial && (trialRunning || Date.now() - openedAt < coolDownMs)) {
      throw Object.assign(new Error('The circuit is open'), { code: 'CIRCUIT_OPEN' });
    }
    trialRunning = isTrial;
    try {
      const result = await call(...args);
      close();
      return result;
    } catch (error) {
      if (isFailure(error)) {
        failures += 1;
        if (isTrial || failures >= maxFailures) openedAt = Date.now();
      } else {
        close();
      }
      throw error;
    } finally {
      if (isTrial) trialRunning = false;
    }
  };
}
