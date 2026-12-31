export function createBreaker(call, { maxFailures, coolDownMs }) {
  let failures = 0;

  return async (...args) => {
    if (failures >= maxFailures) {
      throw Object.assign(new Error('The circuit is open'), { code: 'CIRCUIT_OPEN' });
    }
    try {
      return await call(...args);
    } catch (error) {
      failures += 1;
      throw error;
    }
  };
}
