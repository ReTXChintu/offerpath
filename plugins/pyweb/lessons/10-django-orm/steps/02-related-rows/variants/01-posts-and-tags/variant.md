A `Post` has one `author` and many `tags` (a many-to-many relation). `feed()` gives the right answer with a query for every author and every list of tags.

Get it down to **2** queries, whatever the number of posts, with the same result: only published posts, newest first, each with its author's name and the names of its **public** tags from A to Z.
