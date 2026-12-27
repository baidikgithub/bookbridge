package donation

import (
	"context"
	"strings"
	"time"
)

type Service struct {
	repo *Repository
}

func NewService(repo *Repository) *Service {
	return &Service{repo: repo}
}

// Create lowers the book's available copies and records the recipient in one transaction.
func (s *Service) Create(ctx context.Context, adminID int64, in CreateInput) (*Donation, error) {
	in.School = strings.TrimSpace(in.School)
	switch {
	case in.BookID <= 0:
		return nil, &ValidationError{Message: "book_id is required"}
	case in.VolunteerID <= 0:
		return nil, &ValidationError{Message: "volunteer_id is required"}
	case in.School == "":
		return nil, &ValidationError{Message: "school is required"}
	case in.Grade == nil || *in.Grade < 0 || *in.Grade > 12:
		return nil, &ValidationError{Message: "grade must be between 0 and 12"}
	}
	donatedOn, err := pastDateOrToday("donated_on", in.DonatedOn)
	if err != nil {
		return nil, err
	}
	in.DonatedOn = donatedOn

	var out *Donation
	err = s.repo.InTx(ctx, func(tx *Tx) error {
		// An admin can assign a copy to any registered user.
		ok, err := tx.UserExists(ctx, in.VolunteerID, false)
		if err != nil {
			return err
		}
		if !ok {
			return &ValidationError{Message: "user not found"}
		}

		available, err := tx.LockBookStock(ctx, in.BookID)
		if err != nil {
			return err
		}
		if available < 1 {
			return ErrNoCopies
		}
		if err := tx.TakeCopy(ctx, in.BookID); err != nil {
			return err
		}

		// Save new schools for the picker, and reuse the stored spelling of existing ones.
		in.School, err = tx.EnsureSchool(ctx, in.School)
		if err != nil {
			return err
		}
		id, err := tx.InsertDonation(ctx, in)
		if err != nil {
			return err
		}
		// History: the admin's assignment is the first entry for this copy.
		if err := tx.InsertTransfer(ctx, Transfer{
			DonationID: id, BookID: in.BookID, Kind: "assign",
			FromID: adminID, ToID: in.VolunteerID, TransferredOn: in.DonatedOn,
		}); err != nil {
			return err
		}
		out, err = tx.GetDonation(ctx, id)
		return err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

// Transfer passes a donated copy to another volunteer. Only the volunteer holding it, or an admin,
// can do this. Stock doesn't change: the copy was already counted as donated.
func (s *Service) Transfer(ctx context.Context, actor Actor, id int64, in TransferInput) (*Donation, error) {
	if in.VolunteerID <= 0 {
		return nil, &ValidationError{Message: "volunteer_id is required"}
	}
	on, err := pastDateOrToday("transferred_on", in.TransferredOn)
	if err != nil {
		return nil, err
	}
	isAdmin := actor.Role == "admin"

	var out *Donation
	err = s.repo.InTx(ctx, func(tx *Tx) error {
		cur, err := tx.LockDonation(ctx, id)
		if err != nil {
			return err
		}
		if cur.OwnerID == nil || (*cur.OwnerID != actor.ID && !isAdmin) {
			return ErrNotOwner
		}
		if in.VolunteerID == *cur.OwnerID {
			return &ValidationError{Message: "choose a different volunteer"}
		}
		if on < cur.DonatedOn.Format(time.DateOnly) {
			return &ValidationError{Message: "transferred_on can't be before the donation date"}
		}
		// Volunteers donate to other volunteers; an admin may move a copy to any registered user.
		ok, err := tx.UserExists(ctx, in.VolunteerID, !isAdmin)
		if err != nil {
			return err
		}
		if !ok {
			return &ValidationError{Message: "choose another registered volunteer"}
		}

		if err := tx.InsertTransfer(ctx, Transfer{
			DonationID: id, BookID: cur.BookID, Kind: "transfer",
			FromID: *cur.OwnerID, ToID: in.VolunteerID, TransferredOn: on,
		}); err != nil {
			return err
		}
		if err := tx.SetOwner(ctx, id, in.VolunteerID); err != nil {
			return err
		}
		out, err = tx.GetDonation(ctx, id)
		return err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

// List returns newest donations first.
func (s *Service) List(ctx context.Context, f ListFilter) (*ListResult, error) {
	items, total, err := s.repo.List(ctx, f)
	if err != nil {
		return nil, err
	}
	return &ListResult{Data: items, Total: total, Limit: f.Limit, Offset: f.Offset}, nil
}

// Transfers lists a donated copy's hand-overs, oldest first.
func (s *Service) Transfers(ctx context.Context, donationID int64) ([]Transfer, error) {
	return s.repo.Transfers(ctx, donationID)
}

// History lists assignments and transfers across all users. Records are never removed, so this is
// the complete chain of custody for each copy.
func (s *Service) History(ctx context.Context, f HistoryFilter) (*HistoryResult, error) {
	items, total, err := s.repo.History(ctx, f)
	if err != nil {
		return nil, err
	}
	return &HistoryResult{Data: items, Total: total, Limit: f.Limit, Offset: f.Offset}, nil
}

// pastDateOrToday checks an optional YYYY-MM-DD date, defaulting to today.
func pastDateOrToday(field, raw string) (string, error) {
	now := time.Now()
	if raw == "" {
		return now.Format(time.DateOnly), nil
	}
	d, err := time.Parse(time.DateOnly, raw)
	if err != nil || d.After(now) {
		return "", &ValidationError{Message: field + " must be a past date in YYYY-MM-DD format"}
	}
	return raw, nil
}
