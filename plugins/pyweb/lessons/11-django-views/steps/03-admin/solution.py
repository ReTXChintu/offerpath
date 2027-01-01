from django.contrib import admin

from jobs.models import Job

# Job: title, company (Company: name), status, views.


@admin.register(Job)
class JobAdmin(admin.ModelAdmin):
    list_display = ["title", "company", "status"]
    list_filter = ["status"]
    search_fields = ["title", "company__name"]
    readonly_fields = ["views"]
    list_select_related = ["company"]
    actions = ["close_jobs"]

    @admin.action(description="Close the chosen jobs")
    def close_jobs(self, request, queryset):
        queryset.update(status="closed")
