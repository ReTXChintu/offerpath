INSERT INTO page_views (page, views)
VALUES ('/pricing', 1), ('/blog', 1)
ON CONFLICT (page) DO UPDATE SET views = page_views.views + EXCLUDED.views;
