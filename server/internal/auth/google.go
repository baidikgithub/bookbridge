package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// GoogleConfig says which OAuth clients may sign people in with Google.
type GoogleConfig struct {
	// WebClientID is the "aud" of the ID tokens the app sends. Empty turns Google sign-in off.
	WebClientID string
	// AndroidClientID, when set, must be the token's "azp": the app that asked for it.
	AndroidClientID string
}

// tokenInfoURL is Google's endpoint that checks an ID token's signature and expiry.
const tokenInfoURL = "https://oauth2.googleapis.com/tokeninfo"

var googleIssuers = map[string]bool{"accounts.google.com": true, "https://accounts.google.com": true}

type googleIdentity struct {
	Sub   string
	Email string
	Name  string
}

type googleRequest struct {
	IDToken string `json:"id_token"`
}

// google signs in with a Google ID token: it finds the account linked to that Google
// account, else links the account with the same email, else creates a new one.
func (h *Handler) googleSignIn(w http.ResponseWriter, r *http.Request) {
	if h.google.WebClientID == "" {
		writeError(w, http.StatusServiceUnavailable, "google sign-in is not configured")
		return
	}
	var in googleRequest
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || in.IDToken == "" {
		writeError(w, http.StatusBadRequest, "id_token is required")
		return
	}

	id, err := h.verifyGoogleToken(r.Context(), in.IDToken)
	if err != nil {
		h.log.Warn("google sign-in rejected", "err", err)
		writeError(w, http.StatusUnauthorized, "google sign-in failed")
		return
	}

	u, err := h.findOrCreateGoogleUser(r.Context(), id)
	if err != nil {
		h.fail(w, "google user", err)
		return
	}
	if u.Role != "admin" && u.Role != "volunteer" {
		writeError(w, http.StatusForbidden, "this account cannot sign in")
		return
	}
	h.respondWithToken(w, http.StatusOK, u)
}

// verifyGoogleToken has Google check the token, then checks it was issued for this app.
func (h *Handler) verifyGoogleToken(ctx context.Context, idToken string) (googleIdentity, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, tokenInfoURL+"?id_token="+url.QueryEscape(idToken), nil)
	if err != nil {
		return googleIdentity{}, err
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return googleIdentity{}, fmt.Errorf("tokeninfo: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return googleIdentity{}, fmt.Errorf("tokeninfo: status %d", res.StatusCode)
	}

	var info struct {
		Iss           string `json:"iss"`
		Aud           string `json:"aud"`
		Azp           string `json:"azp"`
		Sub           string `json:"sub"`
		Email         string `json:"email"`
		EmailVerified string `json:"email_verified"`
		Name          string `json:"name"`
	}
	if err := json.NewDecoder(res.Body).Decode(&info); err != nil {
		return googleIdentity{}, fmt.Errorf("tokeninfo body: %w", err)
	}
	switch {
	case !googleIssuers[info.Iss]:
		return googleIdentity{}, fmt.Errorf("unexpected issuer %q", info.Iss)
	case info.Aud != h.google.WebClientID:
		return googleIdentity{}, fmt.Errorf("unexpected audience %q", info.Aud)
	case h.google.AndroidClientID != "" && info.Azp != h.google.AndroidClientID:
		return googleIdentity{}, fmt.Errorf("unexpected authorized party %q", info.Azp)
	case info.Sub == "" || info.Email == "":
		return googleIdentity{}, errors.New("token has no subject or email")
	case info.EmailVerified != "true":
		return googleIdentity{}, errors.New("google email is not verified")
	}

	email := strings.ToLower(strings.TrimSpace(info.Email))
	name := strings.TrimSpace(info.Name)
	if name == "" {
		name, _, _ = strings.Cut(email, "@")
	}
	return googleIdentity{Sub: info.Sub, Email: email, Name: name}, nil
}

func (h *Handler) findOrCreateGoogleUser(ctx context.Context, id googleIdentity) (User, error) {
	// Two tries: if a concurrent sign-in creates the same user first, the second pass finds it.
	for attempt := 0; ; attempt++ {
		u, err := h.findOrCreateGoogleUserOnce(ctx, id)
		var pgErr *pgconn.PgError
		if attempt == 0 && errors.As(err, &pgErr) && pgErr.Code == "23505" {
			continue
		}
		return u, err
	}
}

func (h *Handler) findOrCreateGoogleUserOnce(ctx context.Context, id googleIdentity) (User, error) {
	const cols = `id, name, email, role, created_at`
	scan := func(row pgx.Row) (User, error) {
		var u User
		err := row.Scan(&u.ID, &u.Name, &u.Email, &u.Role, &u.CreatedAt)
		return u, err
	}

	// Already linked to this Google account.
	u, err := scan(h.pool.QueryRow(ctx, `SELECT `+cols+` FROM users WHERE google_sub = $1`, id.Sub))
	if !errors.Is(err, pgx.ErrNoRows) {
		return u, err
	}

	// An existing account with the same (Google-verified) email: link it.
	u, err = scan(h.pool.QueryRow(ctx, `
		UPDATE users SET google_sub = $1 WHERE email = $2 AND google_sub IS NULL
		RETURNING `+cols, id.Sub, id.Email))
	if !errors.Is(err, pgx.ErrNoRows) {
		return u, err
	}

	// New account, with no password. As with email sign-up, the very first account becomes admin.
	return scan(h.pool.QueryRow(ctx, `
		INSERT INTO users (name, email, google_sub, role)
		VALUES ($1, $2, $3, CASE WHEN EXISTS (SELECT 1 FROM users) THEN 'volunteer' ELSE 'admin' END)
		RETURNING `+cols, id.Name, id.Email, id.Sub))
}
