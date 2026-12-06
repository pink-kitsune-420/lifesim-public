// A fake ComfyUI over HTTP (T-1502), for trying `npm run art` and the Pictures page without a GPU:
//   npx tsx scripts/fake-comfy.ts [--port 8188] [--delay 200]
// Pictures are a few bytes each (their seed): not viewable, but enough to see making, resuming and packs work.
import { createServer } from 'node:http';
import { fakeComfy } from '@lifesim/images';

const arg = (n: string, d: string) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1]! : d);
const port = Number(arg('port', '8188'));
const base = `http://127.0.0.1:${port}`;
const fake = fakeComfy(base, Number(arg('delay', '0')));
createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const r = await fake.fetch(`${base}${req.url}`, { method: req.method, body: chunks.length ? Buffer.concat(chunks).toString() : undefined });
  res.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? 'application/json', 'access-control-allow-origin': '*' });
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, '127.0.0.1', () => console.log(`fake ComfyUI at ${base}`));
// /system_stats for the art script's check.
const inner = fake.fetch;
fake.fetch = async (input, init) => (String(input).endsWith('/system_stats') ? Response.json({ system: { fake: true } }) : inner(input, init));
