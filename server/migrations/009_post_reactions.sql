-- Likes, saves and story views on Home feed posts. Posts are defined in the app, so post_id
-- is the post's id string there, not a foreign key.
CREATE TABLE IF NOT EXISTS post_reactions (
	user_id    BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	post_id    TEXT NOT NULL,
	kind       TEXT NOT NULL CHECK (kind IN ('like', 'save', 'view')),
	created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
	PRIMARY KEY (user_id, post_id, kind)
);

CREATE INDEX IF NOT EXISTS post_reactions_post_idx ON post_reactions (post_id, kind);
