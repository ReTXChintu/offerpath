# ==== file: jobs/models.py ====
from django.conf import settings
from django.db import models


class Note(models.Model):
    text = models.CharField(max_length=200)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notes")
    archived = models.BooleanField(default=False)


# ==== file: jobs/serializers.py ====
from rest_framework import serializers

from jobs.models import Note


class NoteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Note
        fields = ["id", "text", "author", "archived"]
        read_only_fields = ["author", "archived"]


# ==== file: config/urls.py ====
from django.urls import include, path

urlpatterns = [path("", include("jobs.urls"))]
