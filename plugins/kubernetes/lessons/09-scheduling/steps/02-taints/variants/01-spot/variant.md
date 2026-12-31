### task
Half of the cluster is **spot** machines: cheap, but the cloud may take them back at any time. They have the label `pool: spot` and the taint `spot=true:NoSchedule`.

The `thumbnails` workers can be interrupted, so they **should prefer** the cheap nodes. When no spot node has room, they must run on a normal node rather than wait.

Tolerate the taint, and express the preference.
