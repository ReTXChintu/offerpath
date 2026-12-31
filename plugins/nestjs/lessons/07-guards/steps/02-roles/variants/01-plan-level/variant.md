A product has plans: `free` (1), `pro` (2), `team` (3). `@MinPlan(2)` on a route or a controller means the user's plan must be **at least** that number.

Finish `PlanGuard`: a method's `@MinPlan` replaces its controller's, a plan that is too low gets a 403, and a route without `@MinPlan` is open to every signed-in user. The user on the request has a `plan` number.
