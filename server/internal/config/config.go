package config

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

type Config struct {
	Port        string
	DatabaseURL string
	JWTSecret   string
	UploadDir   string
	// OCRURL is the base URL of the cover-reading service in ml/.
	OCRURL string
	// GoogleBooksAPIKey is optional; without it Google Books rate-limits lookups.
	GoogleBooksAPIKey string

	// GoogleWebClientID is the audience of the ID tokens the app sends; empty turns Google sign-in off.
	GoogleWebClientID string
	// GoogleAndroidClientID, read from the credentials file, is the client the token must be issued to.
	GoogleAndroidClientID string
}

func Load() (*Config, error) {
	if err := loadDotEnv(); err != nil {
		return nil, err
	}

	c := &Config{
		Port:        getenv("PORT", "8080"),
		DatabaseURL: os.Getenv("DATABASE_URL"),
		JWTSecret:   os.Getenv("JWT_SECRET"),
		UploadDir:   getenv("UPLOAD_DIR", "uploads"),
		OCRURL:      getenv("OCR_URL", "http://localhost:8001"),

		GoogleBooksAPIKey: os.Getenv("GOOGLE_BOOKS_API_KEY"),

		GoogleWebClientID: strings.TrimSpace(os.Getenv("GOOGLE_WEB_CLIENT_ID")),
	}
	if c.DatabaseURL == "" {
		return nil, errors.New("DATABASE_URL is required")
	}
	if len(c.JWTSecret) < 32 {
		return nil, errors.New("JWT_SECRET must be at least 32 characters")
	}
	if c.GoogleWebClientID != "" {
		id, err := readGoogleClientID(getenv("GOOGLE_CREDENTIALS_FILE", "credentials.json"))
		if err != nil {
			return nil, err
		}
		c.GoogleAndroidClientID = id
	}
	return c, nil
}

// loadDotEnv reads the nearest .env file, searching from the working directory up to the
// module root (the folder with go.mod). Variables already set in the environment win.
func loadDotEnv() error {
	dir, err := os.Getwd()
	if err != nil {
		return err
	}
	for {
		path := filepath.Join(dir, ".env")
		if _, err := os.Stat(path); err == nil {
			return parseDotEnv(path)
		}
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			return nil
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return nil
		}
		dir = parent
	}
}

func parseDotEnv(path string) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()

	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, val, ok := strings.Cut(strings.TrimPrefix(line, "export "), "=")
		if !ok {
			continue
		}
		key = strings.TrimSpace(key)
		val = strings.TrimSpace(val)
		if len(val) >= 2 && (val[0] == '"' || val[0] == '\'') && val[len(val)-1] == val[0] {
			val = val[1 : len(val)-1]
		}
		if _, set := os.LookupEnv(key); !set {
			_ = os.Setenv(key, val)
		}
	}
	return sc.Err()
}

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

// readGoogleClientID returns the client_id from an OAuth client JSON file downloaded from
// Google Cloud Console for the Android client ({"installed": {...}}). A missing file, or one
// for another client type, is not an error: tokens are then checked against the web client ID alone.
func readGoogleClientID(path string) (string, error) {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("read %s: %w", path, err)
	}
	var f map[string]struct {
		ClientID string `json:"client_id"`
	}
	if err := json.Unmarshal(data, &f); err != nil {
		return "", fmt.Errorf("parse %s: %w", path, err)
	}
	return f["installed"].ClientID, nil
}
