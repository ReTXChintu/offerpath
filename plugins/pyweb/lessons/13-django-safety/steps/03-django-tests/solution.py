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
        cls.ravi = User.objects.create_user("ravi")
        cls.acme = Company.objects.create(name="Acme")
        cls.mine = Application.objects.create(job="Backend", company=cls.acme, user=cls.asha)
        cls.second = Application.objects.create(job="QA", company=cls.acme, user=cls.asha)
        cls.other = Application.objects.create(job="Secret", company=cls.acme, user=cls.ravi)

    def withdraw(self, application):
        return self.client.post(reverse("jobs:withdraw", args=[application.pk]))

    def test_list_shows_only_my_applications(self):
        self.client.force_login(self.asha)
        res = self.client.get(reverse("jobs:list"))
        self.assertEqual(
            res.json()["applications"],
            [
                {"job": "Backend", "company": "Acme", "status": "sent"},
                {"job": "QA", "company": "Acme", "status": "sent"},
            ],
        )

    def test_list_does_not_query_per_row(self):
        self.client.force_login(self.asha)
        with self.assertNumQueries(3):  # the session, the user, the applications
            self.client.get(reverse("jobs:list"))

    def test_visitors_are_sent_to_the_login(self):
        self.assertEqual(self.client.get(reverse("jobs:list")).status_code, 302)
        res = self.withdraw(self.mine)
        self.assertTrue(res["Location"].startswith("/accounts/login/"))

    def test_withdraw(self):
        self.client.force_login(self.asha)
        self.assertRedirects(self.withdraw(self.mine), reverse("jobs:list"))
        self.mine.refresh_from_db()
        self.assertEqual(self.mine.status, "withdrawn")

    def test_cannot_withdraw_for_somebody_else(self):
        self.client.force_login(self.asha)
        self.assertEqual(self.withdraw(self.other).status_code, 404)
        self.other.refresh_from_db()
        self.assertEqual(self.other.status, "sent")
