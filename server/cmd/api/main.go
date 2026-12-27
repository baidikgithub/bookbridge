package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"bookbridge/internal/auth"
	"bookbridge/internal/book"
	"bookbridge/internal/config"
	"bookbridge/internal/database"
	"bookbridge/internal/donation"
	"bookbridge/internal/drive"
	"bookbridge/internal/feed"
	"bookbridge/internal/middleware"
	"bookbridge/internal/scan"
	"bookbridge/internal/school"
	"bookbridge/internal/stats"
	"bookbridge/internal/upload"
	"bookbridge/internal/user"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
)

func main() {
	if err := run(); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := database.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := database.Migrate(ctx, pool); err != nil {
		return err
	}

	secret := []byte(cfg.JWTSecret)
	authH := auth.NewHandler(pool, secret, auth.GoogleConfig{
		WebClientID:     cfg.GoogleWebClientID,
		AndroidClientID: cfg.GoogleAndroidClientID,
	})
	uploadH, err := upload.NewHandler(cfg.UploadDir)
	if err != nil {
		return err
	}

	r := chi.NewRouter()
	r.Use(chimw.RequestID, chimw.RealIP, chimw.Logger, chimw.Recoverer, chimw.Timeout(30*time.Second))

	r.Get("/health", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("ok")) })
	authH.PublicRoutes(r)
	uploadH.PublicRoutes(r)

	r.Group(func(r chi.Router) {
		r.Use(middleware.Authenticate(secret), middleware.LoadRole(pool))
		authH.Routes(r)
		book.NewHandler(book.NewService(book.NewRepository(pool))).Routes(r)
		donation.NewHandler(donation.NewService(donation.NewRepository(pool))).Routes(r)
		stats.NewHandler(pool).Routes(r)
		user.NewHandler(pool).Routes(r)
		school.NewHandler(pool).Routes(r)
		drive.NewHandler(pool).Routes(r)
		feed.NewHandler(pool).Routes(r)
		uploadH.Routes(r)
		scan.NewHandler(cfg.OCRURL, cfg.GoogleBooksAPIKey).Routes(r)
	})

	srv := &http.Server{Addr: ":" + cfg.Port, Handler: r, ReadHeaderTimeout: 10 * time.Second}
	go func() {
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutdown)
	}()

	slog.Info("listening", "addr", srv.Addr)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
