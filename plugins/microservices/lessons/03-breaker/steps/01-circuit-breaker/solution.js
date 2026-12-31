const isFailure = (error) => error.status === undefined || error.status >= 500;

export function createBreaker(call, { maxFailures, coolDownMs }) {
  let failures = 0;
  let openedAt = null;
  let trialRunning = false;

  /** Takes note of how a call ended. */
  function note(failed, isTrial) {
    if (isTrial) trialRunning = false;
    // A late answer to a call from before the circuit opened says nothing new.
    else if (openedAt !== null) return;

    if (!failed) {
      failures = 0;
      openedAt = null;
    } else if (isTrial || ++failures >= maxFailures) {
      openedAt = Date.now();
    }
  }

  return async (...args) => {
    const isTrial = openedAt !== null;
    if (isTrial && (trialRunning || Date.now() - openedAt < coolDownMs)) {
      throw Object.assign(new Error('The circuit is open'), { code: 'CIRCUIT_OPEN' });
    }
    if (isTrial) trialRunning = true;
    try {
      const result = await call(...args);
      note(false, isTrial);
      return result;
    } catch (error) {
      note(isFailure(error), isTrial);
      throw error;
    }
  };
}
