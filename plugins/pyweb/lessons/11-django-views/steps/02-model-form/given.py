# ==== file: jobs/models.py ====
from django.conf import settings
from django.db import models


class Job(models.Model):
    title = models.CharField(max_length=120)
    salary_min = models.PositiveIntegerField(null=True, blank=True)
    salary_max = models.PositiveIntegerField(null=True, blank=True)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="jobs")


# ==== file: config/urls.py ====
from django.http import HttpResponse
from django.urls import include, path

urlpatterns = [
    path("", include("jobs.urls")),
    path("accounts/login/", lambda request: HttpResponse("log in"), name="login"),
]
# ==== file: jobs/urls.py ====
from django.http import HttpResponse
from django.urls import path

from jobs import views

app_name = "jobs"
urlpatterns = [
    path("jobs/", lambda request: HttpResponse("the list"), name="list"),
    path("jobs/new/", views.job_new, name="new"),
]
# ==== file: jobs/templates/jobs/job_form.html ====
<h1>New job</h1>
<form method="post">
  {% csrf_token %}
  {{ form.as_p }}
  <button>Save</button>
</form>
