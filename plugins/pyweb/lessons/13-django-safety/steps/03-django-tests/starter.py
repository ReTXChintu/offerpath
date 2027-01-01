from django.contrib.auth.models import User
from django.test import TestCase
from django.urls import reverse

from jobs.models import Application, Company

# GET jobs:list answers {"applications": [{"job", "company", "status"}]}.
# POST jobs:withdraw (with the id) sets the status and redirects to the list.


class ApplicationTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.asha = User.objects.create_user("asha")
        cls.acme = Company.objects.create(name="Acme")

    def test_list(self):
        self.client.force_login(self.asha)
        res = self.client.get(reverse("jobs:list"))
        self.assertEqual(res.status_code, 200)
