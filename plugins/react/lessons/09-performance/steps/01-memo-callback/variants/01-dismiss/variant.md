`Inbox` (default export) gets `notifications` (`{ id, text }`) and shows them as `Item`s, each with a `Dismiss …` button, plus a `Refresh time` button that updates an unrelated clock in the header. Each `Item` calls `countRender('Item')`.

Make `Refresh time` render **no items**, and keep dismissing working: dismiss two items one after the other and both must be gone.
