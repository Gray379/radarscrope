import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const FIX = path.join(here, 'fixtures');

export async function fixture(name) {
  return await fs.readFile(path.join(FIX, name), 'utf8');
}

export async function fixtureJson(name) {
  return JSON.parse(await fixture(name));
}

export async function fixtureBytes(name) {
  const buf = await fs.readFile(path.join(FIX, name));
  return new Uint8Array(buf);
}

export function installFetch(routes) {
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    calls.push(u);
    for (const [re, handler] of routes) {
      if (re.test(u)) {
        const res = typeof handler === 'function' ? await handler(u, opts) : handler;
        if (res === null || res === undefined) continue;
        return new Response(res.body === undefined ? '' : res.body, {
          status: res.status || 200,
          headers: { 'content-type': res.type || 'application/json', ...(res.headers || {}) }
        });
      }
    }
    return new Response('not found: ' + u, { status: 404 });
  };
  calls.reset = () => { calls.length = 0; };
  return calls;
}

export function installChrome() {
  const mem = new Map();
  globalThis.chrome = {
    storage: {
      local: {
        async get(keys) {
          const out = {};
          if (keys === null || keys === undefined) {
            for (const [k, v] of mem) out[k] = v;
            return out;
          }
          for (const k of Array.isArray(keys) ? keys : [keys]) if (mem.has(k)) out[k] = mem.get(k);
          return out;
        },
        async set(obj) {
          for (const [k, v] of Object.entries(obj)) mem.set(k, v);
        },
        async remove(keys) {
          for (const k of Array.isArray(keys) ? keys : [keys]) mem.delete(k);
        }
      }
    }
  };
  return mem;
}

export const DAY = 86400000;
