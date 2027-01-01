# ==== file: jobs/urls.py ====
from rest_framework.routers import DefaultRouter

from jobs.views import JobViewSet

router = DefaultRouter()
router.register("jobs", JobViewSet, basename="job")
urlpatterns = router.urls

# ==== file: jobs/views.py ====
from rest_framework import permissions, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from jobs.models import Job
from jobs.serializers import JobSerializer

# Job: title, company, owner (a user), status. JobSerializer is given.


class JobViewSet(viewsets.ModelViewSet):
    serializer_class = JobSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        return Job.objects.filter(owner=self.request.user).select_related("company").order_by("id")

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)

    @action(detail=True, methods=["post"])
    def close(self, request, pk=None):
        job = self.get_object()
        job.status = "closed"
        job.save(update_fields=["status"])
        return Response(self.get_serializer(job).data)
