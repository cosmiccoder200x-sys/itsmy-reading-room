import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import test from 'node:test';
import worker from '../dist/server/index.js';

function fixture() {
  const database = new DatabaseSync(':memory:');
  database.exec(readFileSync('drizzle/0000_reading_room.sql', 'utf8'));
  function prepare(sql, params = []) {
    return {
      bind: (...values) => prepare(sql, values),
      all: async () => ({results: database.prepare(sql).all(...params)}),
      run: async () => database.prepare(sql).run(...params)
    };
  }
  const env = {DB: {prepare}, READING_ROOM_ADMIN_EMAIL: 'owner@example.test'};
  return (path, {user = 'owner', data, origin = 'https://reading.test'} = {}) => {
    const headers = new Headers();
    if (user) {
      headers.set('oai-authenticated-user-id', user);
      headers.set('oai-authenticated-user-email', user + '@example.test');
    }
    if (data !== undefined) {
      headers.set('Origin', origin);
      headers.set('Content-Type', 'application/json');
    }
    return worker.fetch(new Request('https://reading.test' + path, {
      method: data === undefined ? 'GET' : 'POST',
      body: data === undefined ? undefined : JSON.stringify(data),
      headers
    }), env);
  };
}

test('loads the complete source-grounded catalog with owner-only API access', async () => {
  const fetch = fixture();
  const signedOut = await fetch('/api/library', {user: null});
  assert.equal(signedOut.status, 401);
  assert.equal((await signedOut.json()).signIn, 'chatgpt');
  const r = await fetch('/api/library');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
  const {admin, books} = await r.json();
  assert.equal(admin, true);
  assert.equal(books.length, 21);
  assert.equal(books.reduce((sum, book) => sum + book.ideas.length, 0), 255);
  assert.equal(books.filter(book => book.topicGuide).length, 5);
  for (const book of books) {
    for (const key of ['overview', 'takeaway', 'action', 'theme']) assert.ok(book[key]);
    assert.ok(book.tags.length && book.ideas.length);
    assert.equal(new URL(book.source).protocol, 'https:');
  }
});

test('persists progress, favorites, saved and tried flags, scoped to the reader', async () => {
  const fetch = fixture();
  const writes = [
    {kind:'progress', book:17, idea:4, minutes:15},
    {kind:'favorite', book:17, on:true},
    {kind:'saved', book:17, idea:4, on:true},
    {kind:'tried', book:17, idea:4, on:true}
  ];
  for (const data of writes) assert.equal((await fetch('/api/state', {data})).status, 200);
  const state = async user => (await (await fetch('/api/library', {user})).json()).state;
  assert.deepEqual(await state(), {
    'progress:resume': {book:17, idea:4, minutes:15},
    'favorite:17':true, 'saved:17/4':true, 'tried:17/4':true
  });
  assert.deepEqual(await state('other'), {});
  await fetch('/api/state', {data:{...writes[1], on:false}});
  assert.equal((await state())['favorite:17'], undefined);
});

test('rejects invalid writes and allows approved administrators to edit guides', async () => {
  const fetch = fixture();
  const data = {book:0, overview:'Updated summary', takeaway:'Updated takeaway', action:'Updated action'};
  assert.equal((await fetch('/api/guide', {data, user:'other'})).status, 403);
  assert.equal((await fetch('/api/guide', {data, user:null})).status, 401);
  assert.equal((await fetch('/api/guide', {data, origin:'https://other.test'})).status, 403);
  assert.equal((await fetch('/api/state', {data:{kind:'saved', book:0, idea:100, on:true}})).status, 400);
  assert.equal((await fetch('/api/guide', {data:{...data, action:' '}})).status, 400);
  assert.equal((await fetch('/api/guide', {data})).status, 200);
  const {books} = await (await fetch('/api/library')).json();
  assert.equal(books[0].overview, data.overview);
});
