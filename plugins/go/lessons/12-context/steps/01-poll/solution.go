package jobs

import (
	"context"
	"time"
)

// Poll calls check until it says true, with a pause of `every` in between.
// It ends early, with ctx.Err(), when ctx is over.
func Poll(ctx context.Context, every time.Duration, check func(ctx context.Context) (bool, error)) error {
	for {
		done, err := check(ctx)
		if err != nil {
			return err
		}
		if done {
			return nil
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(every):
		}
	}
}
