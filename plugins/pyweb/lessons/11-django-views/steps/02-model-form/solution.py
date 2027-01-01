# ==== file: jobs/forms.py ====
from django import forms

from jobs.models import Job

# Job: title, salary_min, salary_max (both may be empty), owner.


class JobForm(forms.ModelForm):
    class Meta:
        model = Job
        fields = ["title", "salary_min", "salary_max"]

    def clean_title(self):
        title = self.cleaned_data["title"]
        if title.isupper():
            raise forms.ValidationError("Please don't write the title in capitals.")
        return title

    def clean(self):
        data = super().clean()
        low, high = data.get("salary_min"), data.get("salary_max")
        if low is not None and high is not None and high < low:
            self.add_error("salary_max", "The maximum can't be below the minimum.")
        return data

# ==== file: jobs/views.py ====
from django.contrib.auth.decorators import login_required
from django.shortcuts import redirect, render

from jobs.forms import JobForm


@login_required
def job_new(request):
    if request.method == "POST":
        form = JobForm(request.POST)
        if form.is_valid():
            job = form.save(commit=False)
            job.owner = request.user
            job.save()
            return redirect("jobs:list")
    else:
        form = JobForm()
    return render(request, "jobs/job_form.html", {"form": form})
