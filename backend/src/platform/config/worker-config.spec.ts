import { describe, expect, it } from 'vitest';
import { loadWorkerConfig, queueNameFrom } from './worker-config.js';

describe('fila dos documentos por ambiente', () => {
  it('sem WORKER_QUEUE vale a fila "rag"; com ela, API e worker usam o mesmo nome', () => {
    expect(queueNameFrom({})).toBe('rag');
    expect(queueNameFrom({ WORKER_QUEUE: '  ' })).toBe('rag');
    expect(queueNameFrom({ WORKER_QUEUE: ' dev-cristian ' })).toBe(
      'dev-cristian',
    );
    expect(loadWorkerConfig({ WORKER_QUEUE: 'dev-cristian' }).queueName).toBe(
      'dev-cristian',
    );
  });
});
