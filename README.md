# Marginalia

A single-owner reading companion with 21 guides and 255 ideas, indexed by topic and situation. The guide inventory comes from the earlier Marginalia project at commit `396d2721860b7d1cde94df0e21d0eb8cbb8db442`. Entries with uncertain titles or editions keep their topic-guide labels. Examples and takeaways are editorial adaptations.

## Reading features

- Search the catalog by title, author, topic, or situation.
- Use the 2-, 5-, or 15-minute reading modes, or compare advice across books.
- Save favorite books and ideas, mark advice as tried, and resume reading on another device when signed in to the same Sites account.
- Use the responsive reading layout and light or dark theme.

## Hosted edition

Sites gates access with your ChatGPT account. The Worker uses the authenticated account ID for favorites, saved ideas, tried ideas, and reading position in its D1 database. The owner can edit summaries, takeaways, and practical actions via **Edit guides**. The owner email is configured as the runtime secret `MARGINALIA_ADMIN_EMAIL`.

Build with Node 24 using `npm run build` and run `npm test` to check the Worker against an in-memory SQLite database. The build embeds the shared web UI and catalog in the Worker. For local UI preview use `npm run dev`. It uses a simulated local-only identity and an in-memory database.

## Flask on Replit or locally

Choose private visibility for the Replit workspace. Set these values in Replit Secrets or your local environment:

| Variable | Value |
| --- | --- |
| `MARGINALIA_PASSWORD` | A unique password of 16 or more characters |
| `MARGINALIA_SECRET` | A random session-signing secret of at least 32 characters |
| `MARGINALIA_SECURE_COOKIE` | Set to `1` when serving over HTTPS |
| `MARGINALIA_DB` | Optional SQLite path, preferably on a persistent disk |

Run with the configured Replit Run button. Locally, run `python -m pip install -r requirements.txt` followed by `python app.py`, then open `http://localhost:3000`. The owner can manage guides after signing in. The Flask and Sites editions use distinct databases.

Shared files are in `web/` and `books.json`. The Worker handler is in `worker/`, and the database schema is in `drizzle/`.

## Earlier Cloudflare deployment

The root-level `worker.js`, `schema.sql`, `index.html`, `app.js`, and `style.css` are retained for the earlier Cloudflare edition. The current build uses `worker/index.js`, `drizzle/`, and `web/`. The Sites project identity and runtime secrets are managed in the private Sites deployment.
