import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from '../dist/server/index.js';

const db = new DatabaseSync(':memory:');
db.exec(readFileSync('drizzle/0000_reading_room.sql', 'utf8'));
function bind(sql, params = []) {
  return {
    bind: (...values) => bind(sql, values),
    all: async () => ({results: db.prepare(sql).all(...params)}),
    run: async () => db.prepare(sql).run(...params)
  };
}

const portFlag = process.argv.indexOf('--port');
const port = Number(process.env.PORT || (portFlag >= 0 ? process.argv[portFlag + 1] : 3000));
createServer(async (req, res) => {
  try {
    const local = new URL('http://' + req.headers.host);
    const origin = req.headers.origin ? new URL(req.headers.origin) : local;
    const headers = new Headers(req.headers);
    headers.set('oai-authenticated-user-id', 'local-preview');
    headers.set('oai-authenticated-user-email', 'preview@local.test');
    const init = {method: req.method, headers};
    if (!['GET', 'HEAD'].includes(req.method)) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      init.body = Buffer.concat(chunks);
    }
    const response = await worker.fetch(new Request(new URL(req.url, origin), init), {
      DB: {prepare: bind},
      READING_ROOM_ADMIN_EMAIL: 'preview@local.test'
    });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    res.writeHead(500).end('Preview error');
  }
}).listen(port, '0.0.0.0', () => console.log('ItsMy Reading Room preview on port ' + port));
