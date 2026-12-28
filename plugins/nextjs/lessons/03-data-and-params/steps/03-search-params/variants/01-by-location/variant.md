Filter by place instead: read `location` from the query string, and when it is a string keep only the jobs whose `location` **equals** it, ignoring case. Without it, show every job. Render the titles in `<ul data-testid="results">`.

`?location=remote` shows React Developer and Go Developer; `?location=PUNE` shows Node.js Backend Developer.
