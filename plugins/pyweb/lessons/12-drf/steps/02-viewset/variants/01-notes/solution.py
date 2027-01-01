# ==== file: jobs/urls.py ====
from rest_framework.routers import DefaultRouter

from jobs.views import NoteViewSet

router = DefaultRouter()
router.register("notes", NoteViewSet, basename="note")
urlpatterns = router.urls

# ==== file: jobs/views.py ====
from rest_framework import permissions, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from jobs.models import Note
from jobs.serializers import NoteSerializer

# Note: text, author (a user), archived. In a viewset, self.action is "list", "retrieve", ...


class NoteViewSet(viewsets.ModelViewSet):
    serializer_class = NoteSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        notes = Note.objects.filter(author=self.request.user).order_by("id")
        return notes.filter(archived=False) if self.action == "list" else notes

    def perform_create(self, serializer):
        serializer.save(author=self.request.user)

    @action(detail=True, methods=["post"])
    def archive(self, request, pk=None):
        note = self.get_object()
        note.archived = True
        note.save(update_fields=["archived"])
        return Response(status=204)
