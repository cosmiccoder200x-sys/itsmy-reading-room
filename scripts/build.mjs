import {mkdir, readFile, writeFile} from 'node:fs/promises';

const books = JSON.parse(await readFile('books.json', 'utf8'));
const paths = [
  ['/', 'index.html', 'text/html'],
  ['/app.js', 'app.js', 'application/javascript'],
  ['/style.css', 'style.css', 'text/css'],
  ['/icon.svg', 'icon.svg', 'image/svg+xml']
];
const assets = Object.fromEntries(await Promise.all(paths.map(async ([route, file, type]) => [
  route, [type + '; charset=utf-8', await readFile('web/' + file, 'utf8')]
])));
const worker = await readFile('worker/index.js', 'utf8');
await mkdir('dist/server', {recursive: true});
await writeFile('dist/server/index.js', 'const BOOKS = ' + JSON.stringify(books) +
  ';\nconst ASSETS = ' + JSON.stringify(assets) + ';\n' + worker);
