from rest_framework import serializers

from jobs.models import Job

# Job: title, company (Company: name), salary_min, salary_max (both may be empty),
# status, internal_note.


class JobSerializer(serializers.ModelSerializer):
    company_name = serializers.CharField(source="company.name", read_only=True)

    class Meta:
        model = Job
        fields = ["id", "title", "company", "company_name", "salary_min", "salary_max", "status"]
        read_only_fields = ["status"]

    def validate_title(self, value):
        if any(word in value.lower() for word in ("ninja", "rockstar")):
            raise serializers.ValidationError("Describe the job, not a hero.")
        return value

    def validate(self, attrs):
        def value(name):
            return attrs[name] if name in attrs else getattr(self.instance, name, None)

        low, high = value("salary_min"), value("salary_max")
        if low is not None and high is not None and high < low:
            raise serializers.ValidationError({"salary_max": "The maximum can't be below the minimum."})
        return attrs
