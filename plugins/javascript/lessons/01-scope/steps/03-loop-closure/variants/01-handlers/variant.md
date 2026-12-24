`makeHandlers(labels)` returns one click handler per label. Handler number `k` must return `"<k>: <label>"`, so `makeHandlers(['Save', 'Undo'])` gives handlers that return `"0: Save"` and `"1: Undo"`.

Right now every handler returns the same wrong text. Fix it, keeping the loop.
