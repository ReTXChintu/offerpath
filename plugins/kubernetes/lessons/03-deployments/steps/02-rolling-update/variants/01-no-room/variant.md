### task
The same service, on a small cluster that is **full**: there is no room for even one extra pod while the 4 old ones run. The team accepts running with **3** ready pods for the length of a release.

As it is now, a release never finishes: the extra pod stays Pending. Set the rolling update so that:

- there are never more than **4** pods;
- at least **3** pods are ready at every moment;
- the release finishes.
