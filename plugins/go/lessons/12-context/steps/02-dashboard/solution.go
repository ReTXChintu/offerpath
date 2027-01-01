package dashboard

import (
	"context"
	"time"
)

// newsLimit is how long the page waits for the news.
const newsLimit = 300 * time.Millisecond

// API is the services behind the page. All methods end early when ctx is over.
type API interface {
	User(ctx context.Context, id int) (string, error)
	Orders(ctx context.Context, id int) (int, error)
	News(ctx context.Context) ([]string, error)
}

type Page struct {
	User   string
	Orders int
	News   []string // optional
}

// Load gets everything for the page of one user, all at the same time.
func Load(ctx context.Context, api API, id int) (*Page, error) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel() // stops the other calls when one of them fails

	var page Page
	errs := make(chan error, 3) // room for all: nobody stays blocked
	go func() {
		var err error
		page.User, err = api.User(ctx, id)
		errs <- err
	}()
	go func() {
		var err error
		page.Orders, err = api.Orders(ctx, id)
		errs <- err
	}()
	go func() {
		ctx, cancel := context.WithTimeout(ctx, newsLimit)
		defer cancel()
		if news, err := api.News(ctx); err == nil {
			page.News = news
		}
		errs <- nil // the page works without news
	}()

	for range 3 {
		if err := <-errs; err != nil {
			return nil, err
		}
	}
	return &page, nil
}
