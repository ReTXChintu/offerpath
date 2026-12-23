import { turnDetection } from './live-practice.service.js';

describe('live practice turn detection', () => {
  it('never answers or interrupts by itself, with either kind', () => {
    for (const kind of ['semantic', 'server'] as const) {
      expect(turnDetection(kind)).toMatchObject({
        create_response: false,
        interrupt_response: false,
      });
    }
  });

  it('is semantic_vad by default, and server_vad with 700 ms of silence on request', () => {
    expect(turnDetection('semantic')).toEqual({
      type: 'semantic_vad',
      eagerness: 'auto',
      create_response: false,
      interrupt_response: false,
    });
    expect(turnDetection('server')).toMatchObject({
      type: 'server_vad',
      silence_duration_ms: 700,
    });
  });
});
