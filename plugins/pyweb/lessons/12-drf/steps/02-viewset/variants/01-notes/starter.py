# ==== file: jobs/urls.py ====
from rest_framework.routers import DefaultRouter

from jobs.views import NoteViewSet

router = DefaultRouter()
router.register("notes", NoteViewSet)
urlpatterns = router.urls

# ==== file: jobs/views.py ====
from rest_framework import permissions, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from jobs.models import Note
from jobs.serializers import NoteSerializer

# Note: text, author (a user), archived. In a viewset, self.action is "list", "retrieve", ...


class NoteViewSet(viewsets.ModelViewSet):
    queryset = Note.objects.order_by("id")
    serializer_class = NoteSerializer
