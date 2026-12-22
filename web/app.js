const main = document.getElementById('main');
const themeButton = document.getElementById('theme');
const navigation = document.getElementById('navigation');
const editLink = document.getElementById('edit-guides');
const notice = document.getElementById('notice');
const themeKey = 'reading-room-theme';
const previousThemeKey = 'marginalia-theme';
const themeColor = document.querySelector('meta[name=theme-color]');
const readingModes = [2, 5, 15];
const topics = ['Practice', 'Judgment', 'Mind', 'Relationships', 'Influence'];

const icons = {
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-7h6v7"/>',
  library: '<path d="M4 4h4v16H4zm6 0h4v16h-4zm6 2 3-1 4 14-3 1z"/>',
  saved: '<path d="M6 4h12v17l-6-4-6 4z"/>',
  compare: '<path d="M3 5h7v14H3zM14 5h7v14h-7zM6 9h1m-1 4h1m10-4h1m-1 4h1"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  moon: '<path d="M20.9 13.3A9 9 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  check: '<path d="m5 12 4 4L19 6"/>'
};
const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + icons[name] + '</svg>';
const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);
const normalize = value => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const find = id => books.find(book => book.id === Number(id));
const href = (book, idea = 0, mode = 5) => '#read/' + book.id + '/' + idea + '/' + mode;
const list = [{page:'home', label:'Reading room'}, {page:'library', label:'Bookshelf'},
  {page:'saved', label:'Saved'}, {page:'compare', label:'Compare'}];

let books = [];
let state = {};
let admin = false;
let query = '';
let topic = 'All';
let previousPage = 'home';
let timer;
let progressWrites = Promise.resolve();

navigation.innerHTML = list.map(({page, label}) =>
  `<a href="#${page}">${icon(page)}<span>${label}</span></a>`).join('');

function paintTheme(theme) {
  const dark = theme === 'dark';
  document.documentElement.dataset.theme = theme;
  themeColor?.setAttribute('content', dark ? '#090b15' : '#fbfaf7');
  themeButton.innerHTML = icon(dark ? 'sun' : 'moon');
  themeButton.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  themeButton.title = themeButton.getAttribute('aria-label');
}

function loadTheme() {
  let preference;
  try {
    preference = localStorage.getItem(themeKey);
    if (!preference) {
      preference = localStorage.getItem(previousThemeKey);
      if (preference) localStorage.setItem(themeKey, preference);
    }
    localStorage.removeItem(previousThemeKey);
  } catch {}
  return preference === 'light' ? 'light' : 'dark';
}
themeButton.addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(themeKey, theme); } catch {}
  paintTheme(theme);
});
paintTheme(loadTheme());

async function request(path, data) {
  const response = await fetch('/api/' + path, data ? {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(data)
  } : {});
  const payload = await response.json();
  if (!response.ok) {
    const error = new Error(payload.error || 'Something went wrong. Try again.');
    error.status = response.status;
    error.signIn = payload.signIn;
    throw error;
  }
  return payload;
}

function notify(message) {
  notice.textContent = message;
  clearTimeout(timer);
  timer = setTimeout(() => { notice.textContent = ''; }, 4000);
}

const selected = (kind, book, idea) => Boolean(state[kind + ':' + book.id + (kind === 'favorite' ? '' : '/' + idea)]);
function markButton(kind, book, idea, compact = false) {
  const on = selected(kind, book, idea);
  const label = kind === 'favorite' ? (on ? 'Remove from favorites' : 'Add to favorites')
    : kind === 'saved' ? (on ? 'Saved' : 'Save idea') : (on ? 'Tried' : 'Mark as tried');
  return `<button class="${compact ? 'icon-btn bookmark' : 'button secondary'}" type="button"
    data-mark="${kind}" data-book="${book.id}" data-idea="${idea}" aria-pressed="${on}"
    ${compact ? 'aria-label="' + label + ': ' + esc(book.title) + '" title="' + label + '"' : ''}>
    ${icon(kind === 'tried' ? 'check' : 'saved')}${compact ? '' : label}</button>`;
}

const artPalettes = [['#e8432e','#fbd24a','#1b2b8f','#f6efe0'], ['#1b3fd1','#ff8fb1','#fbd24a','#f6efe0'],
  ['#f6efe0','#e8432e','#101010','#1b3fd1'], ['#18a066','#fbd24a','#101010','#f6efe0'],
  ['#ff8fb1','#1b3fd1','#f6efe0','#101010'], ['#fbd24a','#e8432e','#1b3fd1','#101010']];
function art(id) {
  const [bg, a, b, c] = artPalettes[id % 6];
  const shapes = [
    `<circle cx="100" cy="120" r="78" fill="${a}"/><circle cx="140" cy="190" r="34" fill="${b}"/><rect y="236" width="200" height="14" fill="${c}"/>`,
    `<path d="M20 280V130a80 80 0 0 1 160 0V280z" fill="${a}"/><circle cx="100" cy="112" r="30" fill="${b}"/><rect x="20" y="200" width="160" height="10" fill="${c}"/><rect x="20" y="222" width="160" height="10" fill="${c}"/>`,
    `<path d="M0 0h100a100 100 0 0 1-100 100z" fill="${a}"/><path d="M200 140a100 100 0 0 0-100 100h100z" fill="${b}"/><circle cx="50" cy="210" r="40" fill="${c}"/><rect x="110" y="30" width="70" height="70" fill="${c}"/>`,
    `<polygon points="0,280 100,40 200,280" fill="${a}"/><polygon points="60,280 100,170 140,280" fill="${b}"/><circle cx="150" cy="60" r="24" fill="${c}"/>`,
    [[92, a], [68, b], [44, c], [20, bg]].map(([r, fill]) => `<circle cx="100" cy="140" r="${r}" fill="${fill}"/>`).join(''),
    `<path d="M0 140a100 100 0 0 1 200 0z" fill="${a}"/><path d="M0 140h200a100 100 0 0 1-200 0z" fill="${b}"/><rect x="88" y="40" width="24" height="200" fill="${c}"/>`
  ];
  return `<svg viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="200" height="280" fill="${bg}"/>${shapes[(Math.floor(id / 6) + id) % 6]}</svg>`;
}
const jacket = book => `<div class="jacket" aria-hidden="true">${art(book.id)}</div>`;

function card(book) {
  return `<article class="book-card">
    <a class="book-link" href="${href(book)}">
      ${jacket(book)}
      <div class="book-info"><h3>${esc(book.title)}</h3>
        <p>${esc(book.theme)}</p>
        <span class="meta">${book.ideas.length} ideas</span>
      </div>
    </a>${markButton('favorite', book, 0, true)}</article>`;
}

function heading(title, text) {
  return `<section class="page-head"><h1>${title}</h1><p>${text}</p></section>`;
}

const tiles = [
  ['Handle pressure', 'Focus and self-talk', 'contest pressure'],
  ['Build a skill', 'Deliberate practice', 'deliberate practice'],
  ['Decide whether to quit', 'Grit and trade-offs', 'quit'],
  ['Have a tense conversation', 'Listen before you solve', 'conflict']
];
const clusters = {
  'contest pressure': 'focus overthinking performance self-talk',
  'stuck debugging': 'debugging observation feedback',
  'deliberate practice': 'practice mentor feedback',
  'should i quit': 'quit persistence opportunity',
  'friend upset': 'listening empathy conflict',
  'under pressure': 'pressure focus attention',
  'learn faster': 'practice apprenticeship skill'
};

function searchBox() {
  return `<form class="search-wrap" role="search" data-search>${icon('search')}<label class="sr-only" for="search">Search books and advice</label>
    <input type="search" id="search" aria-controls="results" enterkeyhint="search" placeholder="Search books, ideas, or a situation…" value="${esc(query)}" autocomplete="off">
    <kbd aria-hidden="true">/</kbd></form>`;
}

function topicButtons() {
  return `<div class="topics" aria-label="Filter by topic">${['All', ...topics].map(value =>
    `<button type="button" class="chip" data-topic="${value}" aria-pressed="${topic === value}">${value === 'All' ? 'All topics' : value}</button>`
  ).join('')}</div>`;
}

function searchResults() {
  const container = document.getElementById('results');
  if (!container) return;
  const visible = books.filter(book => topic === 'All' || book.topic === topic);
  const count = document.getElementById('result-count');
  if (!query.trim()) {
    count.textContent = visible.length + (visible.length === 1 ? ' guide' : ' guides');
    container.innerHTML = `<div class="book-grid">${visible.map(card).join('')}</div>`;
    return;
  }

  const lower = normalize(query.trim());
  const expanded = Object.entries(clusters).filter(([phrase]) => lower.includes(phrase)).map(([, terms]) => terms);
  const ignored = new Set(['the', 'how', 'should', 'what', 'when', 'with', 'about', 'and', 'for', 'can', 'why', 'you']);
  const tokens = [...new Set([lower, ...expanded].join(' ').split(/[^\p{L}\p{N}-]+/u).filter(token => token.length > 1 && !ignored.has(token)))];
  const matches = visible.flatMap(book => {
    const title = normalize(book.title + ' ' + book.author);
    const metadata = normalize([book.topic, book.theme, ...book.tags].join(' '));
    const base = tokens.reduce((score, token) => score + (title.includes(token) ? 6 : 0) + (metadata.includes(token) ? 3 : 0), 0);
    const ranked = book.ideas.map((idea, index) => {
      const text = normalize([idea, ...(book.lessons?.[index] ?? []), book.cases?.[index] ?? ''].join(' '));
      return {book, index, score: base + tokens.reduce((score, token) => score + (text.includes(token) ? 4 : 0), 0)};
    }).sort((a, b) => b.score - a.score);
    return ranked[0]?.score ? [ranked[0]] : [];
  }).sort((a, b) => b.score - a.score);

  count.textContent = matches.length + (matches.length === 1 ? ' matching guide' : ' matching guides');
  container.innerHTML = matches.length ? `<div class="advice-list">${matches.map(({book, index}) =>
    `<a class="advice-row" href="${href(book, index)}"><span class="category">${esc(book.title)}</span>
    <strong>${esc(book.ideas[index])}</strong><span class="meta">${esc(book.theme)}</span></a>`
  ).join('')}</div>` : '<div class="empty"><h3>No matching advice</h3><p>Try a shorter phrase or choose All topics.</p><button type="button" class="button secondary" data-clear>Clear filters</button></div>';
}

function browse(withSearch = true) {
  return `<section id="browse" class="browse">
    ${withSearch ? searchBox() : ''}${topicButtons()}
    <p class="result-count" id="result-count" role="status"></p><div id="results"></div>
  </section>`;
}

function home() {
  const progress = state['progress:resume'];
  const featured = find(progress?.book) ?? books[0];
  const index = progress?.idea ?? 0;
  const total = featured.ideas.length;
  const percent = Math.round((index + 1) / total * 100);
  const ideas = books.reduce((n, book) => n + book.ideas.length, 0);
  const hour = new Date().getHours();
  const when = hour < 12 ? 'this morning' : hour < 18 ? 'today' : 'tonight';
  const fan = [books[(featured.id + 5) % books.length], featured, books[(featured.id + 11) % books.length]];
  main.innerHTML = `<section class="hero">
    <div class="hero-text">
      <h1>Find the idea you need ${when}.</h1>
      <p class="lede">${ideas} short ideas from ${books.length} books. Search by what you are dealing with, then read for two minutes.</p>
      ${searchBox()}
      <div class="shortcuts">${tiles.map(([label, , value]) =>
        `<button class="chip" type="button" data-query="${esc(value)}">${esc(label)}</button>`).join('')}</div>
    </div>
    <div class="fan" aria-hidden="true">${fan.map((book, i) => `<div class="f f${i}">${art(book.id)}</div>`).join('')}</div>
  </section>
  <section class="resume">
    <div class="resume-cover" aria-hidden="true">${art(featured.id)}</div>
    <div class="resume-text"><p>${progress ? 'Continue reading' : 'Start here'}: ${esc(featured.title)}</p>
      <h2>${esc(featured.ideas[index])}</h2>
      <div class="meter" role="img" aria-label="Idea ${index + 1} of ${total}"><i style="width:${percent}%"></i></div></div>
    <a class="button amber" href="${href(featured, index, progress?.minutes)}">${progress ? 'Resume' : 'Open guide'}</a>
  </section>
  <div class="section-title"><h2>On the shelf</h2><a href="#library">View all guides</a></div>${browse(false)}`;
  searchResults();
}

function library() {
  const ideas = books.reduce((n, book) => n + book.ideas.length, 0);
  main.innerHTML = heading('Bookshelf', books.length + ' guides and ' + ideas + ' ideas. Search by title, topic, or situation.') + browse();
  searchResults();
}

function reader(book, index, mode) {
  const lesson = book.lessons?.[index];
  const example = book.cases?.[index] || book.example;
  const sourceLabel = [10, 11].includes(book.id) ? 'Independent clinical resource'
    : book.source.includes('openlibrary.org') ? 'Find editions in Open Library' : 'Book or author resource';
  const safeSource = new URL(book.source);
  const source = safeSource.protocol === 'https:' ? esc(safeSource.href) : '#';
  main.innerHTML = `<div class="reader-top"><a class="text-link" href="#${previousPage}">Back to ${list.find(item => item.page === previousPage)?.label.toLowerCase() || 'bookshelf'}</a>
    ${markButton('favorite', book, 0, true)}</div>
    <div class="reader-layout">
      <aside class="reader-side">${jacket(book)}
        <details class="contents"><summary>Contents · ${book.ideas.length} ideas</summary><ol>
          ${book.ideas.map((idea, position) =>
            `<li><a href="${href(book, position, mode)}"${position === index ? ' aria-current="step"' : ''}>${esc(idea)}</a></li>`
          ).join('')}
        </ol></details>
      </aside>
      <article class="reading">
        <div class="reader-intro"><span class="category">${esc(book.theme)}${book.topicGuide ? ' · Topic guide' : ''}</span>
          <h1>${esc(book.title)}</h1><p class="meta">${esc(book.author)}</p>
          <p class="overview">${esc(book.overview)}</p></div>
        <div class="modes" aria-label="Reading depth">${readingModes.map(minutes =>
          `<a class="chip" href="${href(book, index, minutes)}" ${mode === minutes ? 'aria-current="true"' : ''}>${minutes} min</a>`
        ).join('')}</div>
        <section class="feature-note">
          <p class="category">Editorial takeaway</p><p class="takeaway">${esc(book.takeaway)}</p>
        </section>
        <section class="panel idea">
          <div class="idea-progress"><span class="category">Idea ${index + 1} of ${book.ideas.length}</span>
            <progress max="${book.ideas.length}" value="${index + 1}" aria-label="Position in guide"></progress></div>
          <h2>${esc(book.ideas[index])}</h2>${lesson ? '<p>' + esc(lesson[0]) + '</p>' : ''}
          <div class="button-row">${markButton('saved', book, index)}${markButton('tried', book, index)}</div>
        </section>
        ${mode >= 5 ? `<section class="panel"><h2>Put it into practice</h2><p>${esc(example)}</p>
          <p><strong>Try this</strong> ${esc(lesson?.[1] || book.action)}</p>
          ${lesson ? '<p><strong>Another way to apply it</strong> ' + esc(book.action) + '</p>' : ''}
        </section>` : `<details class="panel"><summary>One practical action</summary><p>${esc(book.action)}</p></details>`}
        ${mode === 15 ? `<section class="panel"><h2>Explore the idea</h2><p>${esc(book.limit)}</p>
          <p>Write one situation where the idea might help, one where it might fail, and a way to tell the difference.</p>
          <a class="text-link" href="#compare">Compare perspectives across books</a></section>` : ''}
        <div class="reader-pager">
          ${index ? `<a class="button secondary" href="${href(book, index - 1, mode)}">Previous idea</a>` : '<span></span>'}
          <a class="button primary" href="${index + 1 < book.ideas.length ? href(book, index + 1, mode) : '#library'}">${index + 1 < book.ideas.length ? 'Next idea' : 'Back to bookshelf'}</a>
        </div>
        <details class="panel sources"><summary>Sources and reading notes</summary>
          <p>${book.topicGuide ? 'The original list did not confirm a title or edition. This is a topic guide.' : 'The guide uses original paraphrases and practical examples inspired by the book.'}</p>
          <p>${esc(book.limit)}</p><a class="text-link" href="${source}" target="_blank" rel="noopener noreferrer">${sourceLabel}</a>
          <div class="topics">${book.tags.map(value => `<button type="button" class="chip" data-query="${esc(value)}">${esc(value)}</button>`).join('')}</div>
        </details>
      </article>
    </div>`;
  if (matchMedia('(min-width: 800px)').matches) main.querySelector('.contents').open = true;
  const item = {book: book.id, idea: index, minutes: mode};
  const prev = state['progress:resume'];
  if (prev?.book !== item.book || prev.idea !== item.idea || prev.minutes !== item.minutes) {
    state['progress:resume'] = item;
    progressWrites = progressWrites.catch(() => {}).then(() => request('state', {...item, kind: 'progress'}));
    progressWrites.catch(error => {
      if (state['progress:resume'] === item) delete state['progress:resume'];
      notify(error.message);
    });
  }
}

function saved() {
  const favorites = books.filter(book => selected('favorite', book));
  const sections = [['saved', 'Saved ideas'], ['tried', 'Ideas you’ve tried']].map(([kind, label]) => {
    const rows = Object.entries(state).filter(([key, value]) => key.startsWith(kind + ':') && value)
      .map(([key]) => key.slice(kind.length + 1).split('/').map(Number))
      .map(([id, index]) => ({book: find(id), index})).filter(({book, index}) => book?.ideas[index]);
    return `<section class="shelf-section"><h2>${label}</h2>${rows.length ?
      `<div class="advice-list">${rows.map(({book, index}) => `<a class="advice-row" href="${href(book, index)}">
       <span class="category">${esc(book.title)}</span><strong>${esc(book.ideas[index])}</strong></a>`).join('')}</div>` :
      '<div class="empty"><p>Open a guide to add an idea here.</p></div>'}</section>`;
  }).join('');
  main.innerHTML = heading('Saved', 'Your favorite guides, saved advice, and ideas you’ve put to work.') +
    `<section class="shelf-section"><h2>Favorite books</h2>${favorites.length ?
      '<div class="book-grid">' + favorites.map(card).join('') + '</div>' :
      '<div class="empty"><p>Use the bookmark on a book to keep it here.</p><a class="text-link" href="#library">Browse the bookshelf</a></div>'}
    </section>` + sections;
}

const comparisons = [
  ['How can I perform under pressure?', 0, 1,
    'Gallwey looks at attention during execution. Greene looks at the apprenticeship that builds a reliable skill.',
    'Pick one cue to follow during your next contest and one weakness to practice afterward.'],
  ['Should I keep going or change direction?', 2, 4,
    'Grit asks whether a better method could serve an enduring goal. The Almanack asks what else the same time and energy could produce.',
    'Decide what would justify another week of effort and what you would give up to spend it.'],
  ['What is this chart missing?', 3, 5,
    'Factfulness asks for the denominator, trend, and context. Roam asks which picture makes the decision easier to understand.',
    'Redraw one headline number as a trend and a rate. Compare the conclusions you can draw.'],
  ['How should I respond to a tense conversation?', 14, 19,
    'Gray prompts a check on the kind of support someone wants. Greene prompts a check on the motives you are assuming.',
    'Ask one open question and listen to the answer before proposing a solution.']
];

function compare() {
  main.innerHTML = heading('Compare perspectives', 'See how two books approach the same question.') +
    `<div class="compare-grid">${comparisons.map(([question, a, b, description, action]) =>
      `<article class="panel comparison"><h2>${question}</h2><p>${description}</p>
        <div class="compare-links">${[find(a), find(b)].map(book =>
          `<a href="${href(book)}" class="text-link">${esc(book.title)}</a>`).join('')}</div>
        <p><strong>Try this</strong> ${action}</p></article>`
    ).join('')}</div>`;
}

function editGuide(id = books[0].id) {
  const book = find(id);
  if (!book) return;
  main.innerHTML = heading('Edit guides', 'Update the summary, memorable advice, and practical action for a guide.') +
    `<form class="panel editor" id="editor" data-book="${book.id}">
      <label for="guide-select">Guide</label><select id="guide-select">${books.map(entry =>
        `<option value="${entry.id}" ${entry.id === book.id ? 'selected' : ''}>${esc(entry.title)}</option>`
      ).join('')}</select>${[['overview', 'Summary'], ['takeaway', 'Memorable advice'], ['action', 'Practical action']].map(([key, label]) =>
        `<label for="edit-${key}">${label}</label><textarea name="${key}" id="edit-${key}" maxlength="3000" required>${esc(book[key])}</textarea>`
      ).join('')}<button class="button primary" type="submit">Save guide</button>
    </form>`;
}

function route(focus = false) {
  const [raw = 'home', id, position, depth] = location.hash.slice(1).split('/');
  const page = raw || 'home';
  main.dataset.page = page;
  for (const anchor of navigation.querySelectorAll('a')) {
    if (anchor.hash === '#' + (page === 'read' ? 'library' : page)) anchor.setAttribute('aria-current', 'page');
    else anchor.removeAttribute('aria-current');
  }
  if (list.some(item => item.page === page)) previousPage = page;
  if (page === 'library') library();
  else if (page === 'saved') saved();
  else if (page === 'compare') compare();
  else if (page === 'admin' && admin) editGuide();
  else if (page === 'read') {
    const book = find(id);
    const idea = position === undefined ? 0 : Number(position);
    const mode = readingModes.includes(Number(depth)) ? Number(depth) : 5;
    if (book && Number.isInteger(idea) && book.ideas[idea]) reader(book, idea, mode);
    else main.innerHTML = heading('Guide unavailable', 'Choose an available guide from the bookshelf.') +
      '<a class="button secondary" href="#library">Open bookshelf</a>';
  } else home();
  document.title = (page === 'home' ? 'Reading room' : main.querySelector('h1')?.textContent || 'Reading room') + ' · ItsMy Reading Room';
  if (focus) {
    scrollTo(0, 0);
    main.focus({preventScroll: true});
  }
}

function searchFor(value) {
  query = value;
  topic = 'All';
  const focusSearch = () => {
    const box = document.getElementById('search');
    box?.focus();
    box?.setSelectionRange(box.value.length, box.value.length);
  };
  if (location.hash !== '#library') {
    window.addEventListener('hashchange', focusSearch, {once:true});
    location.hash = '#library';
  } else {
    library();
    focusSearch();
  }
}

main.addEventListener('input', event => {
  if (event.target.id === 'search') {
    query = event.target.value;
    searchResults();
  }
});

main.addEventListener('change', event => {
  if (event.target.id === 'guide-select') {
    editGuide(Number(event.target.value));
    document.getElementById('guide-select')?.focus();
  }
});

main.addEventListener('click', async event => {
  const control = event.target.closest('button');
  if (!control) return;
  const {query: situation, topic: category, mark: kind} = control.dataset;
  if (situation) searchFor(situation);
  else if (category || 'clear' in control.dataset) {
    if (category) topic = category;
    else {
      topic = 'All';
      query = '';
      document.getElementById('search').value = '';
      document.getElementById('search').focus();
    }
    for (const button of main.querySelectorAll('[data-topic]')) button.setAttribute('aria-pressed', String(button.dataset.topic === topic));
    searchResults();
  } else if (kind) {
    const book = find(control.dataset.book);
    const idea = Number(control.dataset.idea);
    const on = !selected(kind, book, idea);
    const key = kind + ':' + book.id + (kind === 'favorite' ? '' : '/' + idea);
    control.disabled = true;
    try {
      await request('state', {kind, book: book.id, idea, on});
      if (on) state[key] = true;
      else delete state[key];
      if (main.dataset.page === 'saved' && kind === 'favorite') {
        saved();
        main.querySelector('h1').setAttribute('tabindex', '-1');
        main.querySelector('h1').focus();
      } else if (control.isConnected) {
        const template = document.createElement('template');
        template.innerHTML = markButton(kind, book, idea, control.classList.contains('bookmark'));
        const replacement = template.content.firstElementChild;
        control.replaceWith(replacement);
        replacement.focus({preventScroll: true});
      }
      notify(on ? {favorite:'Added to favorites', saved:'Idea saved', tried:'Marked as tried'}[kind] : 'Removed from your list');
    } catch (error) {
      control.disabled = false;
      control.focus({preventScroll: true});
      notify(error.message);
    }
  }
});

main.addEventListener('submit', async event => {
  if (event.target.hasAttribute('data-search')) {
    event.preventDefault();
    if (main.dataset.page !== 'library' && query.trim()) searchFor(query);
    return;
  }
  if (event.target.id !== 'editor') return;
  event.preventDefault();
  const form = event.target;
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const book = find(form.dataset.book);
    const result = await request('guide', {book: book.id, ...Object.fromEntries(new FormData(form))});
    Object.assign(book, result.guide);
    notify('Guide saved');
  } catch (error) {
    notify(error.message);
  } finally {
    button.disabled = false;
  }
});

window.addEventListener('hashchange', () => {
  if (location.hash !== '#main' && books.length) route(true);
});
document.addEventListener('keydown', event => {
  if (event.key === '/' && !event.ctrlKey && !event.metaKey &&
      !event.target.closest('input, textarea, select, [contenteditable]')) {
    event.preventDefault();
    if (document.getElementById('search')) document.getElementById('search').focus();
    else searchFor('');
  }
});

try {
  ({books, state, admin} = await request('library'));
  editLink.hidden = !admin;
  route();
} catch (error) {
  if (error.status === 401) {
    const action = error.signIn === 'chatgpt'
      ? '<a class="button primary" href="/signin-with-chatgpt?return_to=%2F" target="_top">Continue with ChatGPT</a>'
      : '<a class="button primary" href="/">Sign in</a>';
    main.innerHTML = heading('Sign in to ItsMy Reading Room', 'Open your books and pick up where you left off.') + action;
  } else {
    main.innerHTML = heading('Reading room unavailable', esc(error.message)) +
      '<button type="button" class="button secondary" id="retry">Retry</button>';
    document.getElementById('retry').addEventListener('click', () => location.reload());
  }
} finally {
  main.removeAttribute('aria-busy');
}
