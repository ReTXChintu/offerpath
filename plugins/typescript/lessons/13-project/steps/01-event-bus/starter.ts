type AppEvents = {
  login: { userId: number };
  logout: { reason: string };
  message: { from: string; text: string };
};

function createEventBus() {
  const handlers: Record<string, Array<(payload: any) => void>> = {};
  return {
    on(name: string, handler: (payload: any) => void) {
      (handlers[name] ??= []).push(handler);
    },
    emit(name: string, payload: any) {
      for (const handler of handlers[name] ?? []) handler(payload);
    },
  };
}
