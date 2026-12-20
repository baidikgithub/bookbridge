package scan

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
)

// Book is what a scan found. Every field is optional; the app fills in only what's there.
type Book struct {
	ISBN        *string `json:"isbn,omitempty"`
	Title       *string `json:"title,omitempty"`
	Author      *string `json:"author,omitempty"`
	Subject     *string `json:"subject,omitempty"`
	GradeFrom   *int    `json:"grade_from,omitempty"`
	GradeTo     *int    `json:"grade_to,omitempty"`
	Language    *string `json:"language,omitempty"`
	Description *string `json:"description,omitempty"`
	CoverURL    *string `json:"cover_url,omitempty"`
}

// fillFrom copies the fields b is missing from other.
func (b *Book) fillFrom(other Book) {
	fill := func(dst **string, src *string) {
		if *dst == nil && src != nil {
			*dst = src
		}
	}
	fill(&b.ISBN, other.ISBN)
	fill(&b.Title, other.Title)
	fill(&b.Author, other.Author)
	fill(&b.Subject, other.Subject)
	fill(&b.Language, other.Language)
	fill(&b.Description, other.Description)
	fill(&b.CoverURL, other.CoverURL)
	if b.GradeFrom == nil && b.GradeTo == nil {
		b.GradeFrom, b.GradeTo = other.GradeFrom, other.GradeTo
	}
}

func (b Book) empty() bool { return b.Title == nil && b.Author == nil }

// Lookup asks Open Library and Google Books at the same time. Open Library's title and
// author win; Google Books fills what Open Library lacks (often description and cover).
// found is false when neither knows the ISBN.
func (c *Client) Lookup(ctx context.Context, isbn string) (book Book, found bool, err error) {
	var (
		wg           sync.WaitGroup
		ol, gb       Book
		olErr, gbErr error
	)
	wg.Add(2)
	go func() { defer wg.Done(); ol, olErr = c.openLibrary(ctx, isbn) }()
	go func() { defer wg.Done(); gb, gbErr = c.googleBooks(ctx, isbn) }()
	wg.Wait()

	if olErr != nil {
		c.log.Warn("open library lookup", "isbn", isbn, "err", olErr)
	}
	if gbErr != nil {
		c.log.Warn("google books lookup", "isbn", isbn, "err", gbErr)
	}
	book = ol
	book.fillFrom(gb)
	book.inferFromTitle()
	if book.empty() {
		if olErr != nil && gbErr != nil {
			return Book{}, false, fmt.Errorf("both lookups failed: %w", olErr)
		}
		return Book{}, false, nil
	}
	book.ISBN = &isbn
	return book, true, nil
}

func (c *Client) getJSON(ctx context.Context, rawURL string, dst any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "BookBridge/1.0")
	res, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("%s: status %d", req.URL.Host, res.StatusCode)
	}
	return json.NewDecoder(res.Body).Decode(dst)
}

func (c *Client) openLibrary(ctx context.Context, isbn string) (Book, error) {
	key := "ISBN:" + isbn
	var body map[string]struct {
		Title    string `json:"title"`
		Subtitle string `json:"subtitle"`
		Authors  []struct {
			Name string `json:"name"`
		} `json:"authors"`
		Subjects []struct {
			Name string `json:"name"`
		} `json:"subjects"`
		Cover struct {
			Large  string `json:"large"`
			Medium string `json:"medium"`
		} `json:"cover"`
	}
	u := "https://openlibrary.org/api/books?format=json&jscmd=data&bibkeys=" + url.QueryEscape(key)
	if err := c.getJSON(ctx, u, &body); err != nil {
		return Book{}, err
	}
	d, ok := body[key]
	if !ok {
		return Book{}, nil
	}
	var b Book
	b.Title = joinTitle(d.Title, d.Subtitle)
	names := make([]string, 0, len(d.Authors))
	for _, a := range d.Authors {
		names = append(names, a.Name)
	}
	b.Author = joinNames(names)
	subjects := make([]string, 0, len(d.Subjects))
	for _, s := range d.Subjects {
		subjects = append(subjects, s.Name)
	}
	b.Subject = matchSubject(subjects)
	b.CoverURL = nonEmpty(firstOf(d.Cover.Large, d.Cover.Medium))
	return b, nil
}

func (c *Client) googleBooks(ctx context.Context, isbn string) (Book, error) {
	var body struct {
		Items []struct {
			VolumeInfo struct {
				Title       string   `json:"title"`
				Subtitle    string   `json:"subtitle"`
				Authors     []string `json:"authors"`
				Categories  []string `json:"categories"`
				Description string   `json:"description"`
				Language    string   `json:"language"`
				ImageLinks  struct {
					Thumbnail string `json:"thumbnail"`
				} `json:"imageLinks"`
			} `json:"volumeInfo"`
		} `json:"items"`
	}
	u := "https://www.googleapis.com/books/v1/volumes?q=isbn:" + url.QueryEscape(isbn)
	if c.googleBooksKey != "" {
		// Without a key, Google Books rate-limits shared IPs quickly (HTTP 429).
		u += "&key=" + url.QueryEscape(c.googleBooksKey)
	}
	if err := c.getJSON(ctx, u, &body); err != nil {
		return Book{}, err
	}
	if len(body.Items) == 0 {
		return Book{}, nil
	}
	v := body.Items[0].VolumeInfo
	var b Book
	b.Title = joinTitle(v.Title, v.Subtitle)
	b.Author = joinNames(v.Authors)
	b.Subject = matchSubject(v.Categories)
	b.Description = nonEmpty(v.Description)
	b.Language = languageName(v.Language)
	// Google serves thumbnails over http, which Android blocks; the same URL works over https.
	b.CoverURL = nonEmpty(strings.Replace(v.ImageLinks.Thumbnail, "http://", "https://", 1))
	return b, nil
}

func joinTitle(title, subtitle string) *string {
	title, subtitle = strings.TrimSpace(title), strings.TrimSpace(subtitle)
	if title != "" && subtitle != "" {
		return nonEmpty(title + ": " + subtitle)
	}
	return nonEmpty(title)
}

func joinNames(names []string) *string {
	var out []string
	for _, n := range names {
		// Catalogue names sometimes carry stray punctuation, e.g. "NCERT (".
		if n = strings.Trim(n, " \t,;:.-()[]"); n != "" {
			out = append(out, n)
		}
	}
	return nonEmpty(strings.Join(out, ", "))
}

// subjectKeywords maps catalogue subjects onto the server's subjects (allowedSubjects in
// internal/book/model.go). More specific subjects come first so "Computer Science" beats "Science".
var subjectKeywords = []struct {
	subject  string
	keywords []string
}{
	{"Computer Science", []string{"computer", "computing", "programming", "software"}},
	{"Mathematics", []string{"mathematics", "math", "algebra", "geometry", "arithmetic", "calculus"}},
	{"Biology", []string{"biology", "botany", "zoology"}},
	{"Chemistry", []string{"chemistry"}},
	{"Physics", []string{"physics"}},
	{"Science", []string{"science"}},
	{"History", []string{"history"}},
	{"Geography", []string{"geography"}},
	{"English", []string{"english language", "grammar"}},
	{"Literature", []string{"fiction", "literature", "poetry", "novel", "stories", "drama"}},
}

func matchSubject(categories []string) *string {
	joined := strings.ToLower(strings.Join(categories, " | "))
	if joined == "" {
		return nil
	}
	for _, s := range subjectKeywords {
		for _, k := range s.keywords {
			if strings.Contains(joined, k) {
				subject := s.subject
				return &subject
			}
		}
	}
	return nil
}

var languageNames = map[string]string{
	"en": "English", "hi": "Hindi", "bn": "Bengali", "ta": "Tamil", "te": "Telugu",
	"mr": "Marathi", "gu": "Gujarati", "kn": "Kannada", "ml": "Malayalam", "pa": "Punjabi",
	"ur": "Urdu", "or": "Odia", "as": "Assamese", "sa": "Sanskrit", "fr": "French",
	"de": "German", "es": "Spanish",
}

func languageName(code string) *string {
	if name, ok := languageNames[strings.ToLower(code)]; ok {
		return &name
	}
	return nil
}

func firstOf(values ...string) string {
	for _, v := range values {
		if v != "" {
			return v
		}
	}
	return ""
}

func nonEmpty(s string) *string {
	if s = strings.TrimSpace(s); s == "" {
		return nil
	}
	return &s
}

var titleGradeRe = regexp.MustCompile(`(?i)\b(?:class(?:es)?|grades?|std)\s*[-:.]?\s*(\d{1,2})\b(?:\s*(?:-|–|to|&)\s*(\d{1,2})\b)?`)

// inferFromTitle fills subject and grades from titles like
// "Our Pasts Part 1: Textbook in History for Class 6", common for school textbooks.
func (b *Book) inferFromTitle() {
	if b.Title == nil {
		return
	}
	if b.Subject == nil {
		b.Subject = matchSubject([]string{*b.Title})
	}
	if b.GradeFrom != nil || b.GradeTo != nil {
		return
	}
	m := titleGradeRe.FindStringSubmatch(*b.Title)
	if m == nil {
		return
	}
	low, _ := strconv.Atoi(m[1])
	high := low
	if m[2] != "" {
		high, _ = strconv.Atoi(m[2])
	}
	low, high = min(low, high), max(low, high)
	if low >= 0 && high <= 12 {
		b.GradeFrom, b.GradeTo = &low, &high
	}
}
