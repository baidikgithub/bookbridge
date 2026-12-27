// Package donation records donated copies, keeps book stock in step, and lets the volunteer
// holding a donated copy pass it on to another volunteer.
package donation

import (
	"errors"
	"time"
)

// Error messages here are safe to show to clients.
var (
	ErrNotFound     = errors.New("donation not found")
	ErrBookNotFound = errors.New("book not found")
	ErrNoCopies     = errors.New("no copies available")
	ErrNotOwner     = errors.New("you can only donate books you currently own")
)

// ValidationError is a typed 400 with a client-safe message.
type ValidationError struct {
	Message string
}

func (e *ValidationError) Error() string { return e.Message }

type Donation struct {
	ID            int64     `json:"id"`
	BookID        int64     `json:"book_id"`
	BookTitle     string    `json:"book_title"`
	ChildName     *string   `json:"child_name"`
	Grade         int16     `json:"grade"`
	School        string    `json:"school"`
	DonatedOn     string    `json:"donated_on"`
	VolunteerID   *int64    `json:"volunteer_id"`
	VolunteerName *string   `json:"volunteer_name"`
	OwnerID       *int64    `json:"current_owner_id"`   // who owns the copy now
	OwnerName     *string   `json:"current_owner_name"` // same as volunteer until it's passed on
	Transfers     int       `json:"transfers"`          // how many times it has been passed on
	CreatedAt     time.Time `json:"created_at"`
}

// Transfer is one entry in a copy's donation history: donor, recipient, book and when.
type Transfer struct {
	ID            int64     `json:"id"`
	DonationID    int64     `json:"donation_id"`
	BookID        int64     `json:"book_id"`
	Kind          string    `json:"kind"` // "assign" (admin to user) or "transfer" (owner to volunteer)
	FromID        int64     `json:"from_id"`
	FromName      string    `json:"from_name"`
	ToID          int64     `json:"to_id"`
	ToName        string    `json:"to_name"`
	TransferredOn string    `json:"transferred_on"`
	CreatedAt     time.Time `json:"created_at"`
}

type TransferInput struct {
	VolunteerID   int64  `json:"volunteer_id"`   // who receives it
	TransferredOn string `json:"transferred_on"` // optional, YYYY-MM-DD; defaults to today
}

type CreateInput struct {
	BookID      int64  `json:"book_id"`
	VolunteerID int64  `json:"volunteer_id"` // the volunteer who handed the book over
	Grade       *int16 `json:"grade"`
	School      string `json:"school"`
	DonatedOn   string `json:"donated_on"` // optional, YYYY-MM-DD; defaults to today
}

// HistoryEntry is one row of the admin's history: a single assignment or hand-over, with the
// book's details and who owns that copy now.
type HistoryEntry struct {
	ID             int64     `json:"id"`
	Kind           string    `json:"kind"` // "assign" (admin to user) or "transfer" (owner to volunteer)
	DonationID     int64     `json:"donation_id"`
	BookID         int64     `json:"book_id"`
	BookTitle      string    `json:"book_title"`
	BookAuthor     *string   `json:"book_author"`
	BookSubject    *string   `json:"book_subject"`
	BookCoverURL   *string   `json:"book_cover_url"`
	FromID         int64     `json:"from_id"`
	FromName       string    `json:"from_name"`
	ToID           int64     `json:"to_id"`
	ToName         string    `json:"to_name"`
	TransferredOn  string    `json:"transferred_on"`
	CreatedAt      time.Time `json:"created_at"`
	CurrentOwnerID *int64    `json:"current_owner_id"`
	CurrentOwner   *string   `json:"current_owner_name"`
	RecipientHolds bool      `json:"recipient_still_owns"` // true when this recipient still has the copy
}

// Actor is the signed-in user making a request.
type Actor struct {
	ID   int64
	Role string
}

type ListFilter struct {
	BookID  *int64
	OwnerID *int64 // only copies this user owns now
	Limit   int
	Offset  int
}

type HistoryFilter struct {
	BookID      *int64
	UserID      *int64 // as donor or recipient
	Q           string // book title
	Kind        string // "assign", "transfer" or empty for both
	OldestFirst bool
	Limit       int
	Offset      int
}

type ListResult struct {
	Data   []Donation `json:"data"`
	Total  int        `json:"total"`
	Limit  int        `json:"limit"`
	Offset int        `json:"offset"`
}

type HistoryResult struct {
	Data   []HistoryEntry `json:"data"`
	Total  int            `json:"total"`
	Limit  int            `json:"limit"`
	Offset int            `json:"offset"`
}
