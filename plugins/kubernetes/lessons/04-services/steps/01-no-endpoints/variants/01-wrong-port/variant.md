### task
Another team gave the container's port a name and renamed it last week. Since then the Service `orders` has endpoints, but nobody gets an answer. Their selector also catches too much: it matches **every** backend pod in the namespace, and half of the requests reach the payments service.

Fix the **Service** only: `http://orders` on port 80 must reach the two `orders` pods, and nothing else. Refer to the container's port by its **name**, so the next change of the number needs no change here.
