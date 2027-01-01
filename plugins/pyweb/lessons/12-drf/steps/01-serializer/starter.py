from rest_framework import serializers

from jobs.models import Job

# Job: title, company (Company: name), salary_min, salary_max (both may be empty),
# status, internal_note.


class JobSerializer(serializers.ModelSerializer):
    class Meta:
        model = Job
        fields = "__all__"
