package donation

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"bookbridge/internal/school"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const selectDonation = `
	SELECT d.id, d.book_id, b.title, d.child_name, d.grade, d.school, to_char(d.donated_on, 'YYYY-MM-DD'),
	       d.volunteer_id, u.name, d.current_owner_id, hu.name,
	       (SELECT COUNT(*)::int FROM donation_transfers t WHERE t.donation_id = d.id AND t.kind = 'transfer'), d.created_at
	FROM donations d
	JOIN books b ON b.id = d.book_id
	LEFT JOIN users u ON u.id = d.volunteer_id
	LEFT JOIN users hu ON hu.id = d.current_owner_id`

type Repository struct {
	pool *pgxpool.Pool
}

func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool}
}

// Tx holds the queries that must run together in one transaction.
type Tx struct {
	tx pgx.Tx
}

// InTx commits if fn returns nil and rolls back otherwise. Errors from fn are returned unchanged.
func (r *Repository) InTx(ctx context.Context, fn func(*Tx) error) error {
	return pgx.BeginFunc(ctx, r.pool, func(tx pgx.Tx) error { return fn(&Tx{tx: tx}) })
}

// UserExists reports whether the account exists and, if volunteerOnly is set, is a volunteer.
func (t *Tx) UserExists(ctx context.Context, id int64, volunteerOnly bool) (bool, error) {
	var ok bool
	err := t.tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE id = $1 AND (role = 'volunteer' OR NOT $2))`,
		id, volunteerOnly).Scan(&ok)
	return ok, wrap("check recipient", err)
}

// LockBookStock returns the available copies and locks the row, which stops two admins donating
// the last copy at the same time.
func (t *Tx) LockBookStock(ctx context.Context, bookID int64) (int, error) {
	var available int
	err := t.tx.QueryRow(ctx, `SELECT available_quantity FROM books WHERE id = $1 FOR UPDATE`, bookID).Scan(&available)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrBookNotFound
	}
	return available, wrap("lock book", err)
}

// TakeCopy lowers the book's available copies by one.
func (t *Tx) TakeCopy(ctx context.Context, bookID int64) error {
	_, err := t.tx.Exec(ctx, `UPDATE books SET available_quantity = available_quantity - 1 WHERE id = $1`, bookID)
	return wrap("decrement stock", err)
}

// EnsureSchool saves the school if it's new and returns its stored spelling.
func (t *Tx) EnsureSchool(ctx context.Context, name string) (string, error) {
	s, err := school.Ensure(ctx, t.tx, name)
	return s.Name, wrap("ensure school", err)
}

// InsertDonation records the donation with the recipient as its first owner.
func (t *Tx) InsertDonation(ctx context.Context, in CreateInput) (int64, error) {
	var id int64
	err := t.tx.QueryRow(ctx, `
		INSERT INTO donations (book_id, grade, school, donated_on, volunteer_id, current_owner_id)
		VALUES ($1, $2, $3, $4, $5, $5) RETURNING id`,
		in.BookID, *in.Grade, in.School, in.DonatedOn, in.VolunteerID).Scan(&id)
	return id, wrap("insert donation", err)
}

func (t *Tx) InsertTransfer(ctx context.Context, tr Transfer) error {
	_, err := t.tx.Exec(ctx, `
		INSERT INTO donation_transfers (donation_id, book_id, from_id, to_id, transferred_on, kind)
		VALUES ($1, $2, $3, $4, $5, $6)`,
		tr.DonationID, tr.BookID, tr.FromID, tr.ToID, tr.TransferredOn, tr.Kind)
	return wrap("insert "+tr.Kind, err)
}

type lockedDonation struct {
	OwnerID   *int64
	DonatedOn time.Time
	BookID    int64
}

// LockDonation locks the row so two hand-overs of the same copy can't both succeed.
func (t *Tx) LockDonation(ctx context.Context, id int64) (lockedDonation, error) {
	var d lockedDonation
	err := t.tx.QueryRow(ctx, `SELECT current_owner_id, donated_on, book_id FROM donations WHERE id = $1 FOR UPDATE`, id).
		Scan(&d.OwnerID, &d.DonatedOn, &d.BookID)
	if errors.Is(err, pgx.ErrNoRows) {
		return d, ErrNotFound
	}
	return d, wrap("lock donation", err)
}

func (t *Tx) SetOwner(ctx context.Context, donationID, ownerID int64) error {
	_, err := t.tx.Exec(ctx, `UPDATE donations SET current_owner_id = $1 WHERE id = $2`, ownerID, donationID)
	return wrap("update owner", err)
}

func (t *Tx) GetDonation(ctx context.Context, id int64) (*Donation, error) {
	d, err := scanDonation(t.tx.QueryRow(ctx, selectDonation+` WHERE d.id = $1`, id))
	if err != nil {
		return nil, wrap("read donation", err)
	}
	return &d, nil
}

// List returns one page of donations, newest first, and the total number of matches.
func (r *Repository) List(ctx context.Context, f ListFilter) ([]Donation, int, error) {
	var w whereBuilder
	if f.BookID != nil {
		w.add("d.book_id = $?", *f.BookID)
	}
	if f.OwnerID != nil {
		w.add("d.current_owner_id = $?", *f.OwnerID)
	}

	var total int
	if err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM donations d WHERE `+w.sql(), w.args...).Scan(&total); err != nil {
		return nil, 0, wrap("count donations", err)
	}
	page := w.page(f.Limit, f.Offset)
	rows, err := r.pool.Query(ctx,
		selectDonation+` WHERE `+w.sql()+` ORDER BY d.donated_on DESC, d.id DESC`+page, w.args...)
	if err != nil {
		return nil, 0, wrap("list donations", err)
	}
	out, err := collect(rows, scanDonation)
	return out, total, wrap("list donations", err)
}

// Transfers returns a donated copy's hand-overs, oldest first.
func (r *Repository) Transfers(ctx context.Context, donationID int64) ([]Transfer, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT t.id, t.donation_id, t.book_id, t.kind, t.from_id, f.name, t.to_id, tu.name, to_char(t.transferred_on, 'YYYY-MM-DD'), t.created_at
		FROM donation_transfers t
		JOIN users f ON f.id = t.from_id
		JOIN users tu ON tu.id = t.to_id
		WHERE t.donation_id = $1
		ORDER BY t.transferred_on, t.id`, donationID)
	if err != nil {
		return nil, wrap("list transfers", err)
	}
	out, err := collect(rows, scanTransfer)
	return out, wrap("list transfers", err)
}

// History returns one page of assignments and transfers, and the total number of matches.
func (r *Repository) History(ctx context.Context, f HistoryFilter) ([]HistoryEntry, int, error) {
	var w whereBuilder
	if f.BookID != nil {
		w.add("t.book_id = $?", *f.BookID)
	}
	if f.UserID != nil {
		w.add("(t.from_id = $? OR t.to_id = $?)", *f.UserID)
	}
	if f.Q != "" {
		w.add("b.title ILIKE $?", "%"+f.Q+"%")
	}
	if f.Kind != "" {
		w.add("t.kind = $?", f.Kind)
	}
	order := "DESC"
	if f.OldestFirst {
		order = "ASC"
	}
	from := `
		FROM donation_transfers t
		JOIN books b ON b.id = t.book_id
		JOIN donations d ON d.id = t.donation_id
		JOIN users f ON f.id = t.from_id
		JOIN users tu ON tu.id = t.to_id
		LEFT JOIN users o ON o.id = d.current_owner_id
		WHERE ` + w.sql()

	var total int
	if err := r.pool.QueryRow(ctx, `SELECT COUNT(*)`+from, w.args...).Scan(&total); err != nil {
		return nil, 0, wrap("count history", err)
	}
	page := w.page(f.Limit, f.Offset)
	rows, err := r.pool.Query(ctx, `
		SELECT t.id, t.kind, t.donation_id, b.id, b.title, b.author, b.subject, b.cover_url,
		       t.from_id, f.name, t.to_id, tu.name, to_char(t.transferred_on, 'YYYY-MM-DD'), t.created_at,
		       d.current_owner_id, o.name,
		       -- the recipient still owns it if no later entry moved this copy on
		       NOT EXISTS (SELECT 1 FROM donation_transfers l WHERE l.donation_id = t.donation_id AND l.id > t.id)`+
		from+` ORDER BY t.transferred_on `+order+`, t.created_at `+order+`, t.id `+order+page, w.args...)
	if err != nil {
		return nil, 0, wrap("list history", err)
	}
	out, err := collect(rows, scanHistoryEntry)
	return out, total, wrap("list history", err)
}

// whereBuilder collects AND-ed conditions and their arguments.
type whereBuilder struct {
	clauses []string
	args    []any
}

// add appends a condition; every $? in it refers to v.
func (w *whereBuilder) add(clause string, v any) {
	w.clauses = append(w.clauses, strings.ReplaceAll(clause, "$?", w.bind(v)))
}

func (w *whereBuilder) bind(v any) string {
	w.args = append(w.args, v)
	return "$" + strconv.Itoa(len(w.args))
}

func (w *whereBuilder) sql() string {
	if len(w.clauses) == 0 {
		return "TRUE"
	}
	return strings.Join(w.clauses, " AND ")
}

// page adds limit and offset to the arguments, so call it before reading args.
func (w *whereBuilder) page(limit, offset int) string {
	return " LIMIT " + w.bind(limit) + " OFFSET " + w.bind(offset)
}

// collect scans and closes rows, returning an empty slice rather than nil so JSON shows [].
func collect[T any](rows pgx.Rows, scan func(pgx.Row) (T, error)) ([]T, error) {
	defer rows.Close()
	out := make([]T, 0)
	for rows.Next() {
		v, err := scan(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

func scanDonation(row pgx.Row) (Donation, error) {
	var d Donation
	err := row.Scan(&d.ID, &d.BookID, &d.BookTitle, &d.ChildName, &d.Grade, &d.School, &d.DonatedOn,
		&d.VolunteerID, &d.VolunteerName, &d.OwnerID, &d.OwnerName, &d.Transfers, &d.CreatedAt)
	return d, err
}

func scanTransfer(row pgx.Row) (Transfer, error) {
	var t Transfer
	err := row.Scan(&t.ID, &t.DonationID, &t.BookID, &t.Kind, &t.FromID, &t.FromName, &t.ToID, &t.ToName, &t.TransferredOn, &t.CreatedAt)
	return t, err
}

func scanHistoryEntry(row pgx.Row) (HistoryEntry, error) {
	var e HistoryEntry
	err := row.Scan(&e.ID, &e.Kind, &e.DonationID, &e.BookID, &e.BookTitle, &e.BookAuthor, &e.BookSubject, &e.BookCoverURL,
		&e.FromID, &e.FromName, &e.ToID, &e.ToName, &e.TransferredOn, &e.CreatedAt,
		&e.CurrentOwnerID, &e.CurrentOwner, &e.RecipientHolds)
	return e, err
}

// wrap names the failed query for the server log; nil stays nil.
func wrap(op string, err error) error {
	if err == nil {
		return nil
	}
	return fmt.Errorf("%s: %w", op, err)
}
