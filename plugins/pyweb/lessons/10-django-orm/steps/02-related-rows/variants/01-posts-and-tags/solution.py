from django.db.models import Prefetch

from jobs.models import Post, Tag

# Post: title, author (name), tags (name, public), published.


def feed():
    public_tags = Tag.objects.filter(public=True).order_by("name")
    posts = (
        Post.objects.filter(published=True)
        .select_related("author")
        .prefetch_related(Prefetch("tags", queryset=public_tags, to_attr="public_tags"))
        .order_by("-id")
    )
    return [
        {"title": post.title, "author": post.author.name, "tags": [tag.name for tag in post.public_tags]}
        for post in posts
    ]
