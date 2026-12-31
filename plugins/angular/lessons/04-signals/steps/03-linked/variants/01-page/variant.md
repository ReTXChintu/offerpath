`JobPages` shows 2 jobs per page. When the search text changes, the page must go back to the first one. An `effect` does that today, and for a moment page 2 of a list with one page is asked for.

Make `page` start over by itself: right after `query` changes, `page()` is 1. The buttons still change it, and **the same page stays** when only `jobs` gets a new entry.
