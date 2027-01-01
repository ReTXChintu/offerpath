from jobs.models import Post, Tag

# Post: title, author (name), tags (name, public), published.


def feed():
    return [
        {
            "title": post.title,
            "author": post.author.name,
            "tags": [tag.name for tag in post.tags.filter(public=True).order_by("name")],
        }
        for post in Post.objects.filter(published=True).order_by("-id")
    ]
