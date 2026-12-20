package scan

import "testing"

func TestNormalizeISBN(t *testing.T) {
	cases := map[string]struct {
		want string
		ok   bool
	}{
		"978-0-306-40615-7": {"9780306406157", true},
		"0 8044 2957 X":     {"080442957X", true},
		"9780306406158":     {"", false}, // bad check digit
		"12345":             {"", false},
	}
	for in, c := range cases {
		got, ok := normalizeISBN(in)
		if ok != c.ok || (ok && got != c.want) {
			t.Errorf("normalizeISBN(%q) = %q, %v; want %q, %v", in, got, ok, c.want, c.ok)
		}
	}
}

func TestMatchSubject(t *testing.T) {
	cases := map[string]string{
		"Computers / Programming": "Computer Science",
		"Science":                 "Science",
		"Fiction / Romance":       "Literature",
		"Cooking":                 "",
	}
	for in, want := range cases {
		got := ""
		if s := matchSubject([]string{in}); s != nil {
			got = *s
		}
		if got != want {
			t.Errorf("matchSubject(%q) = %q; want %q", in, got, want)
		}
	}
}

func TestFillFromKeepsExisting(t *testing.T) {
	title, other, desc := "Catalogue title", "OCR title", "From Google"
	b := Book{Title: &title}
	b.fillFrom(Book{Title: &other, Description: &desc})
	if *b.Title != title || b.Description == nil || *b.Description != desc {
		t.Fatalf("fillFrom = %+v", b)
	}
}

func TestInferFromTitle(t *testing.T) {
	title := "Our Pasts Part - 1 Textbook in History for Class - 6 - 654"
	b := Book{Title: &title}
	b.inferFromTitle()
	if b.Subject == nil || *b.Subject != "History" || b.GradeFrom == nil || *b.GradeFrom != 6 || *b.GradeTo != 6 {
		t.Fatalf("inferFromTitle = subject %v grades %v-%v", b.Subject, b.GradeFrom, b.GradeTo)
	}
}

func TestJoinNamesTrimsPunctuation(t *testing.T) {
	if got := joinNames([]string{"NCERT ("}); got == nil || *got != "NCERT" {
		t.Fatalf("joinNames = %v", got)
	}
}
