// Package scan turns a barcode or cover photo into book details for the Add Book form:
// ISBNs are looked up in Open Library and Google Books, and cover photos are read by the
// OCR service in ml/.
package scan

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"regexp"
	"strings"
	"time"

	"bookbridge/internal/httpx"

	"github.com/go-chi/chi/v5"
)

const maxPhotoBytes = 25 << 20 // same limit as /uploads

type Client struct {
	ocrURL         string
	googleBooksKey string
	http           *http.Client
	log            *slog.Logger
}

// NewHandler takes the OCR service's base URL (e.g. http://localhost:8001) and an
// optional Google Books API key.
func NewHandler(ocrURL, googleBooksKey string) *Client {
	return &Client{
		ocrURL:         strings.TrimRight(ocrURL, "/"),
		googleBooksKey: googleBooksKey,
		http:           &http.Client{Timeout: 25 * time.Second},
		log:            slog.Default(),
	}
}

func (c *Client) Routes(r chi.Router) {
	r.Get("/scan/isbn/{isbn}", c.isbn)
	r.Post("/scan/cover", c.cover)
}

type result struct {
	Book
	// Source says where the details came from: "lookup", "ocr" or "ocr+lookup".
	Source string `json:"source"`
}

// isbn returns the catalogue details for a scanned or typed ISBN, or 404.
func (c *Client) isbn(w http.ResponseWriter, r *http.Request) {
	if !httpx.RequireRole(w, r, "admin") {
		return
	}
	isbn, ok := normalizeISBN(chi.URLParam(r, "isbn"))
	if !ok {
		httpx.Error(w, http.StatusBadRequest, "not a valid ISBN")
		return
	}
	book, found, err := c.Lookup(r.Context(), isbn)
	if err != nil {
		httpx.Error(w, http.StatusBadGateway, "book lookup is unavailable right now")
		return
	}
	if !found {
		httpx.Error(w, http.StatusNotFound, "no book found for this ISBN")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": result{Book: book, Source: "lookup"}})
}

// cover reads a cover photo (multipart field "file") with the OCR service. If the text
// holds an ISBN, the catalogue's details replace the OCR guesses.
func (c *Client) cover(w http.ResponseWriter, r *http.Request) {
	if !httpx.RequireRole(w, r, "admin") {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxPhotoBytes+1<<20)
	file, header, err := r.FormFile("file")
	if err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			httpx.Error(w, http.StatusRequestEntityTooLarge, "image must be 25 MB or smaller")
			return
		}
		httpx.Error(w, http.StatusBadRequest, "multipart field \"file\" is required")
		return
	}
	defer file.Close()

	ocr, err := c.readCover(r.Context(), file, header.Filename)
	if err != nil {
		c.log.Warn("ocr", "err", err)
		httpx.Error(w, http.StatusBadGateway, "couldn’t read the cover right now")
		return
	}

	out := result{Book: ocr, Source: "ocr"}
	if ocr.ISBN != nil {
		if book, found, err := c.Lookup(r.Context(), *ocr.ISBN); err == nil && found {
			book.fillFrom(ocr) // keep grades and anything else only the cover shows
			out = result{Book: book, Source: "ocr+lookup"}
		}
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": out})
}

// readCover sends the photo to the OCR service's POST /ocr/extract.
func (c *Client) readCover(ctx context.Context, photo io.Reader, name string) (Book, error) {
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	part, err := form.CreateFormFile("image", firstOf(name, "cover.jpg"))
	if err != nil {
		return Book{}, err
	}
	if _, err := io.Copy(part, photo); err != nil {
		return Book{}, err
	}
	if err := form.Close(); err != nil {
		return Book{}, err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.ocrURL+"/ocr/extract", &body)
	if err != nil {
		return Book{}, err
	}
	req.Header.Set("Content-Type", form.FormDataContentType())
	res, err := c.http.Do(req)
	if err != nil {
		return Book{}, fmt.Errorf("ocr service at %s: %w", c.ocrURL, err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		msg, _ := io.ReadAll(io.LimitReader(res.Body, 512))
		return Book{}, fmt.Errorf("ocr service: status %d: %s", res.StatusCode, msg)
	}

	var parsed struct {
		Fields struct {
			ISBN      *string `json:"isbn"`
			Title     *string `json:"title"`
			Author    *string `json:"author"`
			Subject   *string `json:"subject"`
			GradeFrom *int    `json:"grade_from"`
			GradeTo   *int    `json:"grade_to"`
		} `json:"fields"`
	}
	if err := json.NewDecoder(res.Body).Decode(&parsed); err != nil {
		return Book{}, fmt.Errorf("ocr response: %w", err)
	}
	f := parsed.Fields
	return Book{ISBN: f.ISBN, Title: f.Title, Author: f.Author, Subject: f.Subject, GradeFrom: f.GradeFrom, GradeTo: f.GradeTo}, nil
}

var isbnJunk = regexp.MustCompile(`[\s-]`)

// normalizeISBN strips spaces and hyphens and checks the length and check digit.
func normalizeISBN(raw string) (string, bool) {
	s := strings.ToUpper(isbnJunk.ReplaceAllString(raw, ""))
	switch len(s) {
	case 13:
		sum := 0
		for i, ch := range s {
			if ch < '0' || ch > '9' {
				return "", false
			}
			d := int(ch - '0')
			if i%2 == 1 {
				d *= 3
			}
			sum += d
		}
		return s, sum%10 == 0
	case 10:
		sum := 0
		for i, ch := range s {
			var d int
			switch {
			case ch >= '0' && ch <= '9':
				d = int(ch - '0')
			case ch == 'X' && i == 9:
				d = 10
			default:
				return "", false
			}
			sum += (10 - i) * d
		}
		return s, sum%11 == 0
	}
	return "", false
}
