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

// Load gets everything for the page of one user.
func Load(ctx context.Context, api API, id int) (*Page, error) {
	user, err := api.User(ctx, id)
	if err != nil {
		return nil, err
	}
	orders, err := api.Orders(ctx, id)
	if err != nil {
		return nil, err
	}
	news, err := api.News(ctx)
	if err != nil {
		return nil, err
	}
	return &Page{User: user, Orders: orders, News: news}, nil
}
