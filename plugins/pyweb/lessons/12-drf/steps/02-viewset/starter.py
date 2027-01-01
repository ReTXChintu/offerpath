# ==== file: jobs/urls.py ====
from rest_framework.routers import DefaultRouter

from jobs.views import JobViewSet

router = DefaultRouter()
router.register("jobs", JobViewSet)
urlpatterns = router.urls

# ==== file: jobs/views.py ====
from rest_framework import permissions, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from jobs.models import Job
from jobs.serializers import JobSerializer

# Job: title, company, owner (a user), status. JobSerializer is given.


class JobViewSet(viewsets.ModelViewSet):
    queryset = Job.objects.order_by("id")
    serializer_class = JobSerializer
