const isIdea = (book, idea) => Number.isInteger(idea) && idea >= 0 && idea < book.ideas.length;
const modes = [2, 5, 15];
const fields = ['overview', 'takeaway', 'action'];

const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer'
};

function json(body, status = 200) {
  return Response.json(body, {status, headers});
}

function problem(error, status) {
  return json({error}, status);
}

async function route(request, env) {
  const url = new URL(request.url);
  const asset = ASSETS[url.pathname];
  if (asset && ['GET', 'HEAD'].includes(request.method)) {
    return new Response(request.method === 'HEAD' ? null : asset[1], {
      headers: {...headers, 'Content-Type': asset[0]}
    });
  }

  const path = url.pathname;
  if (!path.startsWith('/api/')) return problem('Page not found.', 404);
  const user = request.headers.get('oai-authenticated-user-id');
  if (!user) return json({error: 'Sign in to your reading room.', signIn: 'chatgpt'}, 401);
  const email = request.headers.get('oai-authenticated-user-email')?.toLowerCase();
  const admin = Boolean(email && email === env.READING_ROOM_ADMIN_EMAIL?.toLowerCase());
  const db = env.DB;

  if (request.method === 'GET' && path === '/api/library') {
    const {results: notes} = await db.prepare('SELECT book_id, body FROM guide_notes').all();
    const {results: records} = await db.prepare(
      'SELECT kind, item, value FROM reading_state WHERE user_id = ?'
    ).bind(user).all();
    const edits = new Map(notes.map(({book_id, body}) => [book_id, JSON.parse(body)]));
    const state = Object.fromEntries(records.map(({kind, item, value}) => [kind + ':' + item, JSON.parse(value)]));
    return json({books: BOOKS.map(book => ({...book, ...edits.get(book.id)})), state, admin});
  }

  if (!['/api/state', '/api/guide'].includes(path)) return problem('Page not found.', 404);
  if (request.method !== 'POST') return problem('Method not allowed.', 405);
  if (request.headers.get('Origin') !== url.origin) return problem('Invalid request origin.', 403);
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) {
    return problem('Send JSON data.', 415);
  }

  const raw = await request.text();
  if (raw.length > 16000) return problem('Request is too large.', 413);
  let data;
  try { data = JSON.parse(raw); } catch { return problem('Invalid JSON.', 400); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return problem('Invalid data.', 400);

  const book = BOOKS.find(entry => entry.id === data.book);
  if (!book) return problem('Guide unavailable.', 400);

  if (path === '/api/guide') {
    if (!admin) return problem('Administrator access is required.', 403);
    if (fields.some(field => typeof data[field] !== 'string' || !data[field].trim() || data[field].length > 3000)) {
      return problem('Enter a summary, takeaway, and action of up to 3,000 characters each.', 400);
    }
    const body = Object.fromEntries(fields.map(field => [field, data[field].trim()]));
    await db.prepare('INSERT INTO guide_notes VALUES (?, ?) ON CONFLICT (book_id) DO UPDATE SET body = excluded.body')
      .bind(book.id, JSON.stringify(body)).run();
    return json({ok: true, guide: body});
  }

  const {kind, idea, minutes, on} = data;
  let item;
  let value;
  if (kind === 'progress' && modes.includes(minutes) && isIdea(book, idea)) {
    item = 'resume';
    value = {book: book.id, idea, minutes};
  } else if (typeof on === 'boolean') {
    if (kind === 'favorite') item = String(book.id);
    if (['saved', 'tried'].includes(kind) && isIdea(book, idea)) item = book.id + '/' + idea;
    value = on;
  }
  if (item === undefined) return problem('Invalid reading action.', 400);

  if (value === false) {
    await db.prepare('DELETE FROM reading_state WHERE user_id = ? AND kind = ? AND item = ?')
      .bind(user, kind, item).run();
  } else {
    await db.prepare('INSERT INTO reading_state VALUES (?, ?, ?, ?) ON CONFLICT (user_id, kind, item) DO UPDATE SET value = excluded.value')
      .bind(user, kind, item, JSON.stringify(value)).run();
  }
  return json({ok: true});
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (error) {
      console.error('Reading room request failed:', error.message);
      return problem('The reading room is temporarily unavailable. Try again.', 503);
    }
  }
};
