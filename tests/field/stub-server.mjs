// tests/field/stub-server.mjs: a tiny stand-in for the real server, used ONLY by the field-app test.
// It serves public/ and implements the API contract in docs/field-api.md in memory. This lets us prove the
// phone side (offline saving, retries, no duplicates) before the real database tables exist.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg', '.png': 'image/png' };

export function startStub() {
  const state = {
    entries: new Map(),      // client_id -> entry body
    photos: new Map(),       // `${client_id}/${photo_id}` -> byte length
    posts: 0,                // how many POST /entries requests arrived (retries included)
    signedOut: false,        // when true, POSTs answer 401 like a server whose session expired
    dropResponses: 0,        // for the next N new entries: save it, then cut the connection before answering
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const readBody = () => new Promise((resolve) => { const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => resolve(Buffer.concat(chunks))); });
    const json = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };

    if (url.pathname === '/api/field/lookups') {
      return json(200, { projects: [{ id: 1, name: 'WASH Station, Honiara', pillar: 'basic_human_needs' }], businesses: [{ id: 1, name: 'Cafe Pilot' }], csrf: 'test-token' });
    }
    if (url.pathname.startsWith('/api/')) {
      if (req.headers['x-csrf-token'] !== 'test-token') return json(403, { error: 'bad token' });
      if (state.signedOut && req.method !== 'GET') return json(401, { error: 'sign in' });
      if (req.method === 'POST' && url.pathname === '/api/field/entries') {
        state.posts += 1;
        const body = JSON.parse((await readBody()).toString('utf8'));
        const existing = state.entries.has(body.client_id);
        if (!existing) state.entries.set(body.client_id, body);
        if (!existing && state.dropResponses > 0) { state.dropResponses -= 1; return req.socket.destroy(); }
        return json(existing ? 200 : 201, { server_id: [...state.entries.keys()].indexOf(body.client_id) + 1 });
      }
      const photo = url.pathname.match(/^\/api\/field\/entries\/([\w-]+)\/photos\/([\w-]+)$/);
      if (req.method === 'PUT' && photo) {
        const bytes = await readBody();
        if (!state.entries.has(photo[1])) return json(404, { error: 'entry not synced yet' });
        const existing = state.photos.has(`${photo[1]}/${photo[2]}`);
        state.photos.set(`${photo[1]}/${photo[2]}`, bytes.length);
        return json(existing ? 200 : 201, { ok: true });
      }
      return json(404, { error: 'not found' });
    }

    // static files from public/ ("/field/" means "/field/index.html")
    let file = path.join(publicDir, url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname);
    if (!file.startsWith(publicDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    return res.end(fs.readFileSync(file));
  });

  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({
    state, base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }),
  })));
}
