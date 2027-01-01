from django.contrib import admin

from jobs.models import Job

# Job: title, company (Company: name), status, views.
admin.site.register(Job)
