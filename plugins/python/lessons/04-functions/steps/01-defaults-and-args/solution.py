def add_tag(tag, tags=None):
    if tags is None:
        tags = []
    tags.append(tag)
    return tags


def make_url(base, *parts, secure=True, **query):
    scheme = "https" if secure else "http"
    url = f"{scheme}://" + "/".join([base, *(str(p) for p in parts)])
    if query:
        url += "?" + "&".join(f"{key}={value}" for key, value in query.items())
    return url
