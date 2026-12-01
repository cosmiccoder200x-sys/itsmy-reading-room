"""Single-owner Flask edition for local use or Replit."""

import hmac
import json
import os
import sqlite3
from pathlib import Path

from flask import Flask, g, jsonify, redirect, request, send_from_directory, session

ROOT = Path(__file__).resolve().parent
BOOKS = {book["id"]: book for book in json.loads((ROOT / "books.json").read_text(encoding="utf-8"))}
SCHEMA = (ROOT / "drizzle/0000_reading_room.sql").read_text(encoding="utf-8")
FIELDS = ("overview", "takeaway", "action")
OWNER = "owner"
ASSETS = {"app.js", "style.css", "icon.svg"}

def reading_room_setting(name, default=None):
    # Reuse settings from existing installations until their names are updated.
    return os.getenv(f"READING_ROOM_{name}", os.getenv(f"MARGINALIA_{name}", default))


app = Flask(__name__, static_folder=None)
app.config.update(
    SECRET_KEY=reading_room_setting("SECRET"),
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Strict",
    SESSION_COOKIE_SECURE=reading_room_setting("SECURE_COOKIE", "0") == "1",
    MAX_CONTENT_LENGTH=16_000,
)


def database():
    if "db" not in g:
        path = reading_room_setting("DB", str(ROOT / "reading.sqlite3"))
        g.db = sqlite3.connect(path, timeout=10)
        g.db.row_factory = sqlite3.Row
    return g.db


def init_database():
    # This runs at startup, before accepting requests.
    with app.app_context():
        database().executescript(SCHEMA.replace("CREATE TABLE ", "CREATE TABLE IF NOT EXISTS "))


@app.teardown_appcontext
def close_database(_error):
    connection = g.pop("db", None)
    if connection:
        connection.close()


def problem(text, code):
    return jsonify(error=text), code


def local_origin():
    origin = request.headers.get("Origin", "")
    if origin == request.host_url.rstrip("/"):
        return True
    # Replit terminates TLS at its edge and forwards the original Host.
    return app.config["SESSION_COOKIE_SECURE"] and origin == "https://" + request.host


@app.after_request
def private(response):
    response.headers.update({
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex, nofollow",
    })
    return response


@app.route("/", methods=["GET", "POST"])
def home():
    if session.get("user") == OWNER:
        return send_from_directory(ROOT / "web", "index.html")
    error = ""
    status = 200
    if request.method == "POST":
        if not local_origin():
            return problem("Invalid request origin.", 403)
        password = reading_room_setting("PASSWORD", "")
        password_input = request.form.get("password", "")
        if password and hmac.compare_digest(password_input.encode(), password.encode()):
            session.clear()
            session["user"] = OWNER
            return redirect("/")
        error, status = '<p role="alert">That password did not match.</p>', 401
    return (
        '<!doctype html><html lang="en"><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        '<title>Sign in · ItsMy Reading Room</title><link rel="stylesheet" href="/style.css">'
        '<main><section class="page-head"><h1>ItsMy Reading Room</h1>'
        '<p>Sign in to your private reading room.</p></section>'
        '<form method="post" class="panel login-form"><label for="password">Password</label>'
        '<input type="password" autocomplete="current-password" id="password" name="password" required>'
        f'{error}<button class="button primary" type="submit">Sign in</button></form></main>',
        status,
    )


@app.get("/<asset>")
def web_asset(asset):
    if asset not in ASSETS:
        return problem("Page not found.", 404)
    return send_from_directory(ROOT / "web", asset)


@app.route("/api/<path:route>", methods=["GET", "POST"])
def api(route):
    if session.get("user") != OWNER:
        return problem("Sign in to your private reading room.", 401)

    if route == "library" and request.method == "GET":
        notes = {row["book_id"]: json.loads(row["body"]) for row in database().execute("SELECT * FROM guide_notes")}
        records = database().execute("SELECT kind, item, value FROM reading_state WHERE user_id = ?", (OWNER,))
        state = {f'{row["kind"]}:{row["item"]}': json.loads(row["value"]) for row in records}
        return jsonify(books=[{**book, **notes.get(book_id, {})} for book_id, book in BOOKS.items()],
                       state=state, admin=True)

    if route not in ("state", "guide"):
        return problem("Page not found.", 404)
    if request.method != "POST":
        return problem("Method not allowed.", 405)
    if not local_origin():
        return problem("Invalid request origin.", 403)
    if not request.is_json:
        return problem("Send JSON data.", 415)
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return problem("Invalid JSON.", 400)

    book_id = data.get("book")
    if type(book_id) is not int or book_id not in BOOKS:
        return problem("Guide unavailable.", 400)
    if route == "guide":
        if any(not isinstance(data.get(name), str) or not data[name].strip() or len(data[name]) > 3000 for name in FIELDS):
            return problem("Enter a summary, takeaway, and action of up to 3,000 characters each.", 400)
        guide = {name: data[name].strip() for name in FIELDS}
        with database() as db:
            db.execute("INSERT INTO guide_notes VALUES (?, ?) ON CONFLICT (book_id) DO UPDATE SET body = excluded.body",
                       (book_id, json.dumps(guide)))
        return jsonify(ok=True, guide=guide)

    kind, idea, minutes, on = (data.get(field) for field in ("kind", "idea", "minutes", "on"))
    valid_idea = type(idea) is int and 0 <= idea < len(BOOKS[book_id]["ideas"])
    if kind == "progress" and valid_idea and type(minutes) is int and minutes in (2, 5, 15):
        item, value = "resume", {"book": book_id, "idea": idea, "minutes": minutes}
    elif kind == "favorite" and type(on) is bool:
        item, value = str(book_id), on
    elif kind in ("saved", "tried") and valid_idea and type(on) is bool:
        item, value = f"{book_id}/{idea}", on
    else:
        return problem("Invalid reading action.", 400)

    with database() as db:
        if value is False:
            db.execute("DELETE FROM reading_state WHERE user_id = ? AND kind = ? AND item = ?",
                       (OWNER, kind, item))
        else:
            db.execute(
                "INSERT INTO reading_state VALUES (?, ?, ?, ?) "
                "ON CONFLICT (user_id, kind, item) DO UPDATE SET value = excluded.value",
                (OWNER, kind, item, json.dumps(value)),
            )
    return jsonify(ok=True)


if __name__ == "__main__":
    if len(reading_room_setting("PASSWORD", "")) < 16 or len(app.config["SECRET_KEY"] or "") < 32:
        raise SystemExit("Set READING_ROOM_PASSWORD (16+ characters) and READING_ROOM_SECRET (32+ characters).")
    init_database()
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "3000")))
