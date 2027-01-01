# ==== file: jobs/forms.py ====
from django import forms

from jobs.models import Job

# Job: title, salary_min, salary_max (both may be empty), owner.


class JobForm(forms.ModelForm):
    class Meta:
        model = Job
        fields = "__all__"

# ==== file: jobs/views.py ====
from django.contrib.auth.decorators import login_required
from django.shortcuts import redirect, render

from jobs.forms import JobForm


def job_new(request):
    form = JobForm()
    return render(request, "jobs/job_form.html", {"form": form})
