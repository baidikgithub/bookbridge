// Package feed stores what each user did with the Home feed's posts: likes, saves and
// which posts they have viewed as stories. Any signed-in user, volunteer or admin, can react.
package feed

import (
	"net/http"
	"regexp"

	"bookbridge/internal/httpx"
	"bookbridge/internal/middleware"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Handler struct{ pool *pgxpool.Pool }

func NewHandler(pool *pgxpool.Pool) *Handler { return &Handler{pool: pool} }

func (h *Handler) Routes(r chi.Router) {
	r.Get("/feed/reactions", h.list)
	r.Put("/feed/posts/{id}/{kind}", h.set)
	r.Delete("/feed/posts/{id}/{kind}", h.unset)
}

// Post ids come from the app's feed content, e.g. "book-week".
var postID = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)

var kinds = map[string]bool{"like": true, "save": true, "view": true}

type reactions struct {
	// Newest first, so Profile can list the latest likes and saves first.
	Liked  []string `json:"liked"`
	Saved  []string `json:"saved"`
	Viewed []string `json:"viewed"`
	// Likes from everyone, per post.
	LikeCounts map[string]int `json:"like_counts"`
}

// list returns the caller's likes, saves and views, and everyone's like counts.
func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	me, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	out := reactions{Liked: []string{}, Saved: []string{}, Viewed: []string{}, LikeCounts: map[string]int{}}

	rows, err := h.pool.Query(r.Context(), `
		SELECT post_id, kind FROM post_reactions WHERE user_id = $1 ORDER BY created_at DESC`, me)
	if err != nil {
		httpx.Internal(w, "list reactions", err)
		return
	}
	defer rows.Close()
	for rows.Next() {
		var id, kind string
		if err := rows.Scan(&id, &kind); err != nil {
			httpx.Internal(w, "scan reaction", err)
			return
		}
		switch kind {
		case "like":
			out.Liked = append(out.Liked, id)
		case "save":
			out.Saved = append(out.Saved, id)
		case "view":
			out.Viewed = append(out.Viewed, id)
		}
	}
	if err := rows.Err(); err != nil {
		httpx.Internal(w, "list reactions", err)
		return
	}

	counts, err := h.pool.Query(r.Context(), `
		SELECT post_id, COUNT(*)::int FROM post_reactions WHERE kind = 'like' GROUP BY post_id`)
	if err != nil {
		httpx.Internal(w, "count likes", err)
		return
	}
	defer counts.Close()
	for counts.Next() {
		var id string
		var n int
		if err := counts.Scan(&id, &n); err != nil {
			httpx.Internal(w, "scan like count", err)
			return
		}
		out.LikeCounts[id] = n
	}
	if err := counts.Err(); err != nil {
		httpx.Internal(w, "count likes", err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

// set adds a like, save or view. Doing it twice is fine.
func (h *Handler) set(w http.ResponseWriter, r *http.Request) {
	me, id, kind, ok := h.params(w, r)
	if !ok {
		return
	}
	if _, err := h.pool.Exec(r.Context(), `
		INSERT INTO post_reactions (user_id, post_id, kind) VALUES ($1, $2, $3)
		ON CONFLICT DO NOTHING`, me, id, kind); err != nil {
		httpx.Internal(w, "add reaction", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// unset removes a like, save or view. Removing one that isn't there is fine.
func (h *Handler) unset(w http.ResponseWriter, r *http.Request) {
	me, id, kind, ok := h.params(w, r)
	if !ok {
		return
	}
	if _, err := h.pool.Exec(r.Context(), `
		DELETE FROM post_reactions WHERE user_id = $1 AND post_id = $2 AND kind = $3`, me, id, kind); err != nil {
		httpx.Internal(w, "remove reaction", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) params(w http.ResponseWriter, r *http.Request) (int64, string, string, bool) {
	me, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "unauthorized")
		return 0, "", "", false
	}
	id, kind := chi.URLParam(r, "id"), chi.URLParam(r, "kind")
	if !postID.MatchString(id) {
		httpx.Error(w, http.StatusBadRequest, "invalid post id")
		return 0, "", "", false
	}
	if !kinds[kind] {
		httpx.Error(w, http.StatusBadRequest, "kind must be like, save or view")
		return 0, "", "", false
	}
	return me, id, kind, true
}
