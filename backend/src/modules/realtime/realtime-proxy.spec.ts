import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

// REG-REALTIME-003: sem repassar o upgrade, o Nginx do frontend transformava o
// handshake de /api/v1/realtime em GET comum (404) e o social não atualizava.
describe('proxy do realtime no Nginx do frontend', () => {
  it('repassa o upgrade de WebSocket para a API', async () => {
    const conf = await readFile(
      new URL('../../../../frontend/nginx.conf', import.meta.url),
      'utf8',
    );
    const api = conf.slice(conf.indexOf('location /api/'));
    expect(conf).toMatch(/map \$http_upgrade \$connection_upgrade/);
    expect(api).toMatch(/proxy_http_version 1\.1;/);
    expect(api).toMatch(/proxy_set_header Upgrade \$http_upgrade;/);
    expect(api).toMatch(/proxy_set_header Connection \$connection_upgrade;/);
  });
});
