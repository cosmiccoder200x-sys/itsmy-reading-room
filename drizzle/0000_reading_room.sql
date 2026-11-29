CREATE TABLE reading_state (
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  item TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (user_id, kind, item)
);
--> statement-breakpoint
CREATE TABLE guide_notes (
  book_id INTEGER PRIMARY KEY,
  body TEXT NOT NULL
);
