`page.tsx` should now show the blog posts and where the companies are. Load `getPosts()` and `getCompanies()` from `@/lib/data` **at the same time**, then render:

- every post title in `<ul data-testid="posts">`;
- every company city in `<ul data-testid="cities">`.
