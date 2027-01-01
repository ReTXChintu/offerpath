---
id: django-views
title: Views, forms and the admin
order: 11
minutes: 28
interviewWeight: 2
topics: [django, django views, django forms, django admin, csrf]
---

## step views-and-urls
title: URLs by name, answers by function
kind: code
lang: python
check: lib
minutes: 9

### concept
A **view** is a function from a request to a response. It isn't tied to a path by a decorator. That is done in `urls.py`, and each path gets a **name**:

```python
# shop/urls.py
app_name = "shop"
urlpatterns = [
    path("books/", views.book_list, name="list"),
    path("books/<int:book_id>/", views.book_detail, name="detail"),
]

# anywhere else: never write the path by hand
reverse("shop:detail", args=[7])          # "/books/7/"
```

```python
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.views.decorators.http import require_GET, require_POST

@require_GET                                       # anything else is a 405
def book_detail(request, book_id):
    book = get_object_or_404(Book, pk=book_id)
    return JsonResponse({"id": book.pk, "title": book.title})
```

- `<int:book_id>` decides whether the path **matches**. `/books/abc/` is a 404, and not a 422 as in FastAPI.
- A view gets **every** method unless you restrict it.
- `request.GET` holds the query string (also on a POST), `request.POST` a submitted form, `request.body` the raw bytes, for JSON.
- `JsonResponse` takes a dict. For a list it needs `safe=False`.

Instead of functions you will also see **class-based views** (`ListView`, `DetailView`, `CreateView`). They save code for standard pages, and cost a look into the docs to find out which method to override.

### interview
Django keeps routing apart from views: urls.py maps named patterns to functions, and everywhere else I build links from the name with reverse or the url tag, so a path can change in one place. Path converters are part of matching, so a wrong type is a 404. I restrict each view to its methods, because a GET that changes data skips the CSRF check and can be triggered by a link.

### task
Finish `jobs/views.py` and `jobs/urls.py` (namespace `jobs`, included at the root of the site):

- `GET /jobs/`, name `list`: `{"jobs": [{"id", "title"}, …]}` by id, or only those with `?status=`;
- `GET /jobs/<id>/`, name `detail`: `{"id", "title", "status"}`, or a 404;
- `POST /jobs/<id>/close/`, name `close`: sets the status to `closed` and redirects to the detail page. A GET there is a **405** and changes nothing.

### hints
1. Start with urls.py: three patterns, each with a name, and the namespace at the top.
2. The decorators for the allowed methods stand above the view function.
3. The redirect shortcut takes the name of a route and its arguments, so the path isn't repeated.

## step model-form
title: A form that checks itself
kind: code
lang: python
check: lib
minutes: 11

### concept
A **form** does for HTML what a serializer or a Pydantic model does for JSON: it reads strings, converts and validates them, and keeps the errors beside the input so the page can show both again. A **ModelForm** takes its fields from a model:

```python
class BookForm(forms.ModelForm):
    class Meta:
        model = Book
        fields = ["title", "pages"]              # name them: "__all__" lets in whatever is added later

    def clean_title(self):                       # one field
        return self.cleaned_data["title"].strip()

    def clean(self):                             # across fields
        data = super().clean()
        if data.get("pages") == 1:
            self.add_error("pages", "That is a leaflet.")
        return data
```

The view has one shape you will see in every Django project:

```python
def book_new(request):
    if request.method == "POST":
        form = BookForm(request.POST)
        if form.is_valid():
            book = form.save()                   # save(commit=False) gives you the object to complete first
            return redirect("shop:detail", book.pk)
    else:
        form = BookForm()
    return render(request, "shop/book_form.html", {"form": form})
```

The redirect after a successful POST matters: otherwise a reload sends the form again.

**CSRF**: every POST form in a template needs `{% csrf_token %}`. The middleware refuses a POST without it with a 403. Don't switch it off with `csrf_exempt` to make an error go away. It protects every view that uses the session cookie.

### interview
A ModelForm takes its fields and basic validation from the model, and I list the fields explicitly so a new column isn't editable by accident. The view validates, saves and redirects, and shows the same form with its errors when it isn't valid. Values that must not come from the user, such as the owner, I set on the object with save commit false.

### task
Write `JobForm` and the view `job_new`. The template is given and shows the form and its errors.

- the form has `title`, `salary_min` and `salary_max`. The `owner` is **not** in it;
- a `title` that is all capitals ("BACKEND DEVELOPER") is refused, with an error on `title`;
- a `salary_max` below `salary_min` is an error on `salary_max`;
- a valid POST stores the job with the signed-in user as `owner`, and redirects to `/jobs/`;
- an invalid POST shows the form again, with what was typed, and stores nothing;
- without a login, the view sends the visitor to the login page.

### hints
1. The form needs its Meta class with the list of fields, one method for the title and one for both salaries.
2. In the check across fields, use get on the cleaned data: a field that failed its own check isn't in there.
3. Save the form without committing, set the owner on the object, then save that.
4. There is a decorator for views that need a login.

## step admin
title: The admin, in ten lines
kind: code
lang: python
check: lib
minutes: 8

### concept
The admin is why many companies choose Django: back-office screens for every model, with search, filters, permissions and a history, from a few lines:

```python
@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    list_display = ["title", "author", "pages"]
    list_filter = ["format"]
    search_fields = ["title", "author__name"]
    readonly_fields = ["added_at"]
    list_select_related = ["author"]
    actions = ["mark_out_of_print"]

    @admin.action(description="Mark as out of print")
    def mark_out_of_print(self, request, queryset):
        queryset.update(out_of_print=True)
```

It is a tool for **colleagues you trust**, not a product for customers. If you start to bend it to a customer's workflow, write views instead. In production people put it behind a VPN or an extra login and move it away from `/admin/`.

### interview
The admin gives the team a back office on day one: lists, search, filters and permissions per model from a small class. I use it for internal staff only. The things I watch are N+1 queries in the list, fields that must be read-only, and who has staff access.

### task
Register `Job` in `jobs/admin.py`:

- the list shows `title`, `company` and `status`, and can be filtered by `status`;
- the search looks in the title and in the **company's name**;
- `views` is shown on the edit page but can't be changed;
- an action `close_jobs` sets the chosen jobs to `closed`.

### hints
1. Each bullet of the task is one attribute of the admin class.
2. For the search across the relation, use the same double underscore as in a filter.
3. The action is a method that gets the request and a queryset of the chosen rows. Its name goes into the list of actions.
