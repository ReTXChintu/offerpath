import re


def slugify(title, max_length=50):
    if not title or not title.strip():
        raise ValueError("title is empty")
    slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
    return slug[:max_length].rstrip("-")
