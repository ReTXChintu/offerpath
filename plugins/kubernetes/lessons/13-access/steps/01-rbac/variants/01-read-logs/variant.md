### task
The support team (the group `support`) must be able to look at the shop when something breaks. Now their role lets them see the list of pods, but `kubectl logs` answers *Forbidden*, and somebody has added Secrets "to make it work".

Fix the Role `viewer` in the namespace `shop`. The group may:

- `get` and `list` **Pods**, and `get` their **logs** (the resource `pods/log`);
- `get` and `list` **Events** (in the core group).

It must not read Secrets, and must not run commands in pods (`pods/exec`).
