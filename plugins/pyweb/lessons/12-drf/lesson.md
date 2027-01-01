---
id: drf
title: Django REST Framework
order: 12
minutes: 29
interviewWeight: 3
topics: [django rest framework, drf, serializers, viewsets, rest api, permissions, throttling]
---

## step serializer
title: A serializer works in both directions
kind: code
lang: python
check: lib
minutes: 9

### concept
Django itself speaks HTML. **Django REST Framework** (DRF) is the package nearly every Django API uses. Its **serializer** is one class for both directions: it turns an object into JSON, and validates JSON into an object. In Nest terms: the input DTO, the output DTO and the mapper in one.

```python
from rest_framework import serializers

class BookSerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source="author.name", read_only=True)

    class Meta:
        model = Book
        fields = ["id", "title", "pages", "author", "author_name"]
        read_only_fields = ["pages"]               # shown, and ignored when sent

    def validate_title(self, value):               # one field
        if "draft" in value.lower():
            raise serializers.ValidationError("Not a final title.")
        return value

    def validate(self, attrs):                     # across fields
        ...
        return attrs
```

```python
serializer = BookSerializer(data=request.data)
serializer.is_valid(raise_exception=True)          # a 400 with {"title": ["..."]}
book = serializer.save()
```

- A bad body is a **400** here, not FastAPI's 422.
- `write_only=True` is for what comes in and never goes out, such as a password.
- On a PATCH (`partial=True`) the fields that weren't sent are **missing** in `attrs`. A rule across fields has to take the old value from `self.instance`.

### interview
A DRF serializer validates input and shapes output in one class, and a ModelSerializer derives its fields from the model, including the unique and length checks. I list the fields explicitly and mark the ones clients can't set as read-only. In validate I remember partial updates: on a PATCH the other field may be missing, so I read it from the instance.

### task
Write `JobSerializer` (the views are given):

- it shows `id`, `title`, `company` (the id), `company_name`, `salary_min`, `salary_max` and `status`. The model's `internal_note` must not appear, and can't be set;
- `status` is shown, but a client can't set it;
- the title may not contain "ninja" or "rockstar", in any case: an error on `title`;
- a `salary_max` below `salary_min` is an error on `salary_max`, **also** when a PATCH changes only one of the two.

### hints
1. For the company's name, declare a field whose source goes through the relation, and make it read-only.
2. A dict as the argument of the validation error puts the message on the field you name.
3. For each of the two salaries: use the new value if it was sent, otherwise the value of the instance, if there is one.
4. Sent as null is not the same as not sent, so look whether the key is there.

## step viewset
title: A viewset that only shows your rows
kind: code
lang: python
check: lib
minutes: 10

### concept
A **viewset** has all the actions of one resource, and a **router** makes the URLs for them:

```python
class BookViewSet(viewsets.ModelViewSet):        # list, create, retrieve, update, partial_update, destroy
    serializer_class = BookSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):                      # which rows exist for this request
        return Book.objects.filter(shelf__owner=self.request.user)

    def perform_create(self, serializer):        # a hook around save()
        serializer.save(added_by=self.request.user)

    @action(detail=True, methods=["post"])       # POST /books/7/lend/
    def lend(self, request, pk=None):
        book = self.get_object()                 # from get_queryset: a 404 for other people's rows
        ...
        return Response({"lent": True})

router = DefaultRouter()
router.register("books", BookViewSet, basename="book")
urlpatterns = router.urls
```

`get_queryset` is the important one. Every action, also your own, looks for its row **in there**, so one line decides what a user can see, change and delete. A plain `queryset = Book.objects.all()` with a check in some of the methods is how rows leak.

`basename` is needed when there is no `queryset` attribute for the router to take a name from.

### interview
A ModelViewSet gives me the standard actions, and the router derives the URLs. I always scope get_queryset to the current user, so retrieve, update, delete and custom actions all answer 404 for rows that belong to somebody else. The owner is set in perform_create from the request and never read from the body.

### task
`JobViewSet` shows every job to everyone. Change it:

- only signed-in users, and each one sees, changes and deletes **only their own** jobs. Somebody else's job is a 404;
- a new job belongs to the signed-in user, whatever the body says;
- the list needs at most **2** queries, whatever its length (`company_name` is in the output);
- `POST /jobs/<id>/close/` closes one of your jobs and returns it, as JSON, with a 200.

### hints
1. Replace the queryset attribute with the method, and filter by the user of the request. The router then needs a basename.
2. Load the company together with the jobs in that same method.
3. The custom action is a method with a decorator that says it is about one row. Get the row from the viewset's own helper, not from the model.

## step permissions-throttle
title: Who may write, and how often
kind: code
lang: python
check: lib
minutes: 9

### concept
A **permission** class answers two questions, at two moments:

```python
class IsAuthorOrReadOnly(permissions.BasePermission):
    def has_permission(self, request, view):                  # before the view runs: no row yet
        return request.method in permissions.SAFE_METHODS or request.user.is_authenticated

    def has_object_permission(self, request, view, obj):      # inside get_object(): this row
        return request.method in permissions.SAFE_METHODS or obj.author == request.user
```

`has_object_permission` runs only in `get_object()`. It does **not** filter a list, and it isn't called at all if you fetch the row yourself.

A **throttle** limits how often. `UserRateThrottle` counts per user, `AnonRateThrottle` per address, `ScopedRateThrottle` per named part of the API:

```python
class ExportThrottle(UserRateThrottle):
    rate = "10/day"                      # in a real project: a scope, with its rate in the settings
```

Over the limit the answer is a **429** with `Retry-After`. The counters live in Django's cache. The default cache is the memory of **one process**, so four workers allow four times the rate. Use Redis there.

DRF's throttle is meant for fair use, not for defence: it isn't exact when many requests come at once. For login attempts and attacks, limit in the proxy too.

### interview
Permissions have two levels: has_permission runs before the view, has_object_permission when the view fetches the row, and it doesn't filter lists, so the queryset still has to be scoped. Throttling counts in the cache, so with several workers it needs a shared cache such as Redis. I see it as fair use, and do brute-force protection separately.

### task
The job board is public to read. Finish it:

- anyone may list and read jobs;
- only signed-in users may create one. Without a login that is a **401 or 403**;
- only the **owner** may change or delete a job. For somebody else it is a **403**: the job is public, so a 404 would hide nothing;
- `POST /jobs/<id>/report/` works for signed-in users, **3 times a minute** for each user, over all jobs. The fourth is a 429. Reading is not limited.

### hints
1. Write one permission class with both methods. Reading methods have a constant in DRF.
2. Reporting is a POST on a row that belongs to somebody else. Your permission class would refuse it, so the action needs permissions of its own.
3. The decorator of an action takes the same settings as the class: permissions and throttles.
4. A throttle class of your own needs a scope, which keeps its counter apart from others, and a rate.
