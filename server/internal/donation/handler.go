package donation

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"bookbridge/internal/httpx"
	"bookbridge/internal/middleware"

	"github.com/go-chi/chi/v5"
)

type Handler struct {
	svc *Service
}

func NewHandler(svc *Service) *Handler {
	return &Handler{svc: svc}
}

func (h *Handler) Routes(r chi.Router) {
	r.Get("/donations", h.list)
	r.Post("/donations", h.create)
	r.Post("/donations/{id}/transfer", h.transfer)
	r.Get("/donations/{id}/transfers", h.transfers)
	r.Get("/transfers", h.history)
}

// create is admin only.
func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	if !httpx.RequireRole(w, r, "admin") {
		return
	}
	var in CreateInput
	if err := httpx.Decode(r, &in); err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid json body")
		return
	}
	d, err := h.svc.Create(r.Context(), actorFrom(r).ID, in)
	if err != nil {
		writeServiceError(w, "create donation", err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"data": d})
}

// list accepts book_id, and owner=me for the donated copies the caller owns right now
// (holder=me is the older name).
func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	limit, offset, ok := pageParams(w, r, 20, 100)
	if !ok {
		return
	}
	bookID, ok := idQuery(w, r, "book_id")
	if !ok {
		return
	}
	f := ListFilter{BookID: bookID, Limit: limit, Offset: offset}
	q := r.URL.Query()
	if q.Get("owner") == "me" || q.Get("holder") == "me" {
		me := actorFrom(r).ID
		f.OwnerID = &me
	}
	res, err := h.svc.List(r.Context(), f)
	if err != nil {
		writeServiceError(w, "list donations", err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func (h *Handler) transfer(w http.ResponseWriter, r *http.Request) {
	id, ok := idParam(w, r)
	if !ok {
		return
	}
	var in TransferInput
	if err := httpx.Decode(r, &in); err != nil {
		httpx.Error(w, http.StatusBadRequest, "invalid json body")
		return
	}
	d, err := h.svc.Transfer(r.Context(), actorFrom(r), id, in)
	if err != nil {
		writeServiceError(w, "transfer donation", err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": d})
}

func (h *Handler) transfers(w http.ResponseWriter, r *http.Request) {
	id, ok := idParam(w, r)
	if !ok {
		return
	}
	out, err := h.svc.Transfers(r.Context(), id)
	if err != nil {
		writeServiceError(w, "list transfers", err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

// history is admin only. Optional filters: book_id, user_id (as donor or recipient), q (book title)
// and kind. order=asc gives oldest first; default newest first.
func (h *Handler) history(w http.ResponseWriter, r *http.Request) {
	if !httpx.RequireRole(w, r, "admin") {
		return
	}
	limit, offset, ok := pageParams(w, r, 50, 200)
	if !ok {
		return
	}
	bookID, ok := idQuery(w, r, "book_id")
	if !ok {
		return
	}
	userID, ok := idQuery(w, r, "user_id")
	if !ok {
		return
	}
	q := r.URL.Query()
	f := HistoryFilter{
		BookID:      bookID,
		UserID:      userID,
		Q:           strings.TrimSpace(q.Get("q")),
		OldestFirst: q.Get("order") == "asc",
		Limit:       limit,
		Offset:      offset,
	}
	if k := q.Get("kind"); k == "assign" || k == "transfer" {
		f.Kind = k
	}
	res, err := h.svc.History(r.Context(), f)
	if err != nil {
		writeServiceError(w, "list history", err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

func writeServiceError(w http.ResponseWriter, op string, err error) {
	var ve *ValidationError
	switch {
	case errors.As(err, &ve):
		httpx.Error(w, http.StatusBadRequest, ve.Message)
	case errors.Is(err, ErrNotFound), errors.Is(err, ErrBookNotFound):
		httpx.Error(w, http.StatusNotFound, err.Error())
	case errors.Is(err, ErrNoCopies):
		httpx.Error(w, http.StatusConflict, err.Error())
	case errors.Is(err, ErrNotOwner):
		httpx.Error(w, http.StatusForbidden, err.Error())
	default:
		httpx.Internal(w, op, err)
	}
}

func actorFrom(r *http.Request) Actor {
	id, _ := middleware.UserIDFromContext(r.Context())
	role, _ := middleware.RoleFromContext(r.Context())
	return Actor{ID: id, Role: role}
}

// The helpers below write a 400 and return false when the request is malformed.

func idParam(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		httpx.Error(w, http.StatusBadRequest, "invalid donation id")
		return 0, false
	}
	return id, true
}

// idQuery parses an optional id query parameter, returning nil when absent.
func idQuery(w http.ResponseWriter, r *http.Request, key string) (*int64, bool) {
	raw := r.URL.Query().Get(key)
	if raw == "" {
		return nil, true
	}
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, key+" must be an integer")
		return nil, false
	}
	return &id, true
}

// pageParams reads limit and offset, capping limit at maxLimit.
func pageParams(w http.ResponseWriter, r *http.Request, defLimit, maxLimit int) (limit, offset int, ok bool) {
	limit, err := httpx.IntQuery(r, "limit", defLimit)
	if err != nil || limit < 1 {
		httpx.Error(w, http.StatusBadRequest, "limit must be a positive integer")
		return 0, 0, false
	}
	offset, err = httpx.IntQuery(r, "offset", 0)
	if err != nil || offset < 0 {
		httpx.Error(w, http.StatusBadRequest, "offset must be >= 0")
		return 0, 0, false
	}
	return min(limit, maxLimit), offset, true
}
