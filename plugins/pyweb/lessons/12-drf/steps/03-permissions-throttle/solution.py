from rest_framework import permissions, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from jobs.models import Job
from jobs.serializers import JobSerializer

# Job: title, company, owner (a user), status.
REPORTS = []


class IsOwnerOrReadOnly(permissions.BasePermission):
    def has_permission(self, request, view):
        return request.method in permissions.SAFE_METHODS or request.user.is_authenticated

    def has_object_permission(self, request, view, obj):
        return request.method in permissions.SAFE_METHODS or obj.owner == request.user


class ReportThrottle(UserRateThrottle):
    scope = "report"
    rate = "3/min"


class JobViewSet(viewsets.ModelViewSet):
    queryset = Job.objects.select_related("company").order_by("id")
    serializer_class = JobSerializer
    permission_classes = [IsOwnerOrReadOnly]

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[permissions.IsAuthenticated],
        throttle_classes=[ReportThrottle],
    )
    def report(self, request, pk=None):
        job = self.get_object()
        REPORTS.append((request.user.username, job.pk))
        return Response({"reported": True})
