package jobs

import (
	"context"
	"time"
)

// Poll calls check until it says true, with a pause of `every` in between.
func Poll(ctx context.Context, every time.Duration, check func(ctx context.Context) (bool, error)) error {
	for {
		done, err := check(context.Background())
		if err != nil {
			return err
		}
		if done {
			return nil
		}
		time.Sleep(every)
	}
}
