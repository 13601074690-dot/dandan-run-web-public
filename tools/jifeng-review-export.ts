import type { Plugin } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

/** Local development only: explicit review-button exports use a fixed output directory. */
export function jifengReviewExport(): Plugin {
  return {
    name: 'jifeng-local-review-export', apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__jifeng-review-media', async (request, response) => {
        const key = new URL(request.url ?? '/', 'http://localhost').searchParams.get('name') ?? '';
        const allowed = ['opening', 'chase', 'capture-nannan', 'capture-lulu', 'capture-tete', 'frame'];
        if (request.method !== 'POST' || !allowed.includes(key)) { response.statusCode = 400; response.end(); return; }
        const chunks: Buffer[] = []; let length = 0;
        try {
          for await (const chunk of request) { length += chunk.length; if (length > 64 * 1024 * 1024) throw Error('Media too large'); chunks.push(Buffer.from(chunk)); }
          const folder = resolve(server.config.root, 'output/jifeng-update-20261109');
          await mkdir(folder, { recursive: true });
          await writeFile(resolve(folder, `jifeng_${key}_final.${key === 'frame' ? 'png' : 'webm'}`), Buffer.concat(chunks));
          response.end('saved');
        } catch (error) { response.statusCode = 400; response.end(String(error)); }
      });
      server.middlewares.use('/__jifeng-review-export', async (request, response) => {
        if (request.method !== 'POST') { response.statusCode = 405; response.end(); return; }
        try {
          const chunks: Buffer[] = []; let length = 0;
          for await (const chunk of request) {
            length += chunk.length;
            if (length > 64 * 1024 * 1024) throw Error('Review sample too large');
            chunks.push(Buffer.from(chunk));
          }
          const payload = JSON.parse(Buffer.concat(chunks).toString());
          if (!['nannan', 'lulu', 'tete'].includes(payload.character)) throw Error('Invalid review character');
          const folder = resolve(server.config.root, 'output/jifeng-capture-20261109');
          await mkdir(folder, { recursive: true });
          const name = `case-${payload.character}.json`;
          await writeFile(resolve(folder, name), JSON.stringify(payload));
          response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify({ saved: name }));
        } catch (error) { response.statusCode = 400; response.end(String(error)); }
      });
    },
  };
}
