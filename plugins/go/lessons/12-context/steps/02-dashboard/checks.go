package dashboard

import (
	"context"
	"errors"
	"lab"
	"sync"
	"time"
)

type labCall struct {
	after time.Duration
	err   error
}

type labAPI struct {
	user, orders, news labCall

	mu        sync.Mutex
	cancelled []string
}

func (a *labAPI) wait(ctx context.Context, name string, c labCall) error {
	select {
	case <-time.After(c.after):
		return c.err
	case <-ctx.Done():
		a.mu.Lock()
		defer a.mu.Unlock()
		a.cancelled = append(a.cancelled, name)
		return ctx.Err()
	}
}

func (a *labAPI) User(ctx context.Context, id int) (string, error) {
	return "Asha", a.wait(ctx, "User", a.user)
}
func (a *labAPI) Orders(ctx context.Context, id int) (int, error) {
	return 3, a.wait(ctx, "Orders", a.orders)
}
func (a *labAPI) News(ctx context.Context) ([]string, error) {
	return []string{"Sale"}, a.wait(ctx, "News", a.news)
}

func Checks() {
	const ms = time.Millisecond
	down := errors.New("orders are down")
	lab.Check("All three at the same time", func(t *lab.T) {
		t.Bubble(func() {
			start := time.Now()
			page, err := Load(context.Background(), &labAPI{user: labCall{after: 200 * ms}, orders: labCall{after: 250 * ms}, news: labCall{after: 100 * ms}}, 7)
			t.NoError(err, "Load")
			t.Ok(page != nil, "Load returned a nil page without an error.")
			t.Equal(*page, Page{"Asha", 3, []string{"Sale"}}, "the page")
			t.Equal(time.Since(start), 250*ms, "the time for calls of 200, 250 and 100 ms")
		})
	})
	lab.Check("Slow or failing news: the page comes without them", func(t *lab.T) {
		t.Bubble(func() {
			start := time.Now()
			page, err := Load(context.Background(), &labAPI{user: labCall{after: 50 * ms}, orders: labCall{after: 50 * ms}, news: labCall{after: time.Hour}}, 7)
			t.NoError(err, "Load with slow news")
			t.Ok(page != nil && page.User == "Asha" && page.Orders == 3 && len(page.News) == 0, "The page with slow news is %s.", lab.Show(page))
			t.Equal(time.Since(start), newsLimit, "the time with news that take an hour")
			page, err = Load(context.Background(), &labAPI{news: labCall{err: errors.New("news are down")}}, 7)
			t.NoError(err, "Load with failing news")
			t.Ok(page != nil && page.User == "Asha" && len(page.News) == 0, "The page with failing news is %s.", lab.Show(page))
		})
	})
	lab.Check("A required call fails: its error at once, and the rest is cancelled", func(t *lab.T) {
		t.Bubble(func() {
			start := time.Now()
			api := &labAPI{user: labCall{after: time.Minute}, orders: labCall{after: 20 * ms, err: down}, news: labCall{after: 100 * ms}}
			page, err := Load(context.Background(), api, 7)
			t.Equal(time.Since(start), 20*ms, "the time until Load returned")
			t.Ok(errors.Is(err, down), "Orders failed with %q, but Load returned %v.", down, err)
			t.Ok(page == nil, "With an error the page should be nil.")
			time.Sleep(ms)
			api.mu.Lock()
			defer api.mu.Unlock()
			t.Equal(len(api.cancelled), 2, "calls that were cancelled (User and News were still running)")
		})
	})
	lab.Check("The caller gives up: Load ends", func(t *lab.T) {
		t.Bubble(func() {
			ctx, cancel := context.WithTimeout(context.Background(), 40*ms)
			defer cancel()
			start := time.Now()
			_, err := Load(ctx, &labAPI{user: labCall{after: time.Minute}, orders: labCall{after: time.Minute}, news: labCall{after: time.Minute}}, 7)
			t.Equal(time.Since(start), 40*ms, "the time until Load returned")
			t.Ok(errors.Is(err, context.DeadlineExceeded), "Load should return context.DeadlineExceeded; it returned %v.", err)
		})
	})
}
