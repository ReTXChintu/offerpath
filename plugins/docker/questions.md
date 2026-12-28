# Docker and CI/CD interview questions

Short model answers. Say them in your own words. Each one links back to something you practised in the lessons.

### 1. What is the difference between an image and a container?
An image is a read-only template made of layers: a base OS layer, the app, its dependencies and how to start it. A container is a running (or stopped) instance of an image, with its own writable layer, network and processes. One image can run as many containers.

### 2. How is a container different from a virtual machine?
A VM runs a whole guest operating system on virtual hardware. A container is a normal process on the host's kernel, isolated with namespaces (its own view of processes, network and files) and limited with cgroups (CPU, memory). So containers start in milliseconds and use far less memory, but they share the host kernel, so the isolation is weaker than a VM's.

### 3. How does the Docker build cache work, and how do you order a Dockerfile for it?
Each instruction makes a layer, reused while the instruction and its inputs are unchanged; for COPY, Docker hashes the copied files. The first instruction that misses the cache is rebuilt with everything after it. So I put what changes rarely first: copy package.json and package-lock.json, run npm ci, and only then copy the source, so a code change doesn't reinstall dependencies.

### 4. CMD vs ENTRYPOINT?
CMD is the default command, replaced by any arguments after the image name in docker run. ENTRYPOINT is the fixed executable, and docker run arguments are appended to it. Together, ENTRYPOINT is the program and CMD its default arguments, for example tini as the entrypoint and node with the script as the command.

### 5. Exec form vs shell form, and why does it matter for shutdown?
Exec form, a JSON array, starts the program directly as PID 1, so it receives SIGTERM from docker stop. Shell form runs it under /bin/sh -c; the shell is PID 1 and doesn't forward signals, so the app never shuts down gracefully and is killed after the 10-second timeout. I use exec form, run node rather than npm, and add tini so PID 1 handles signals and reaps zombies.

### 6. What is a multi-stage build and why use it?
A Dockerfile with several FROM stages, where only the last stage becomes the image. I compile in a build stage with all dependencies and copy only the output, such as dist and production node_modules, into a clean final stage. The shipped image is much smaller, has no compilers, source or devDependencies, and so has a smaller attack surface.

### 7. How do you make a Node.js image small and secure?
A pinned slim or Alpine base, a multi-stage build, npm ci with omit dev, a .dockerignore, NODE_ENV production, running as the non-root node user with files copied with chown, no secrets in any layer, a HEALTHCHECK, and a vulnerability scan such as Docker Scout or Trivy in CI. I also rebuild regularly to pick up base image patches.

### 8. What goes in a .dockerignore, and why?
It keeps files out of the build context: node_modules, because dependencies are installed inside the image for its own platform; .git; logs, coverage and build output; and every .env file, so secrets never reach a layer. It makes builds faster and safer. The last matching pattern wins, so exceptions with an exclamation mark come after the pattern they override.

### 9. ARG vs ENV?
ARG is a build-time variable set with --build-arg; it is not in the running container. ENV is set at build time and in every container from the image. An ARG declared before FROM is only usable in FROM lines unless declared again inside the stage. Neither is a safe place for secrets.

### 10. How do you handle secrets during a Docker build?
Never with ARG, ENV or COPY: they stay in the image history or a layer even if a later step deletes the file. I use BuildKit secret mounts, RUN with mount type secret, which expose the secret as a file only during that one command, and pass it with docker build --secret or the secrets input of the build-push action. Runtime secrets come from the platform: Compose secrets, Kubernetes Secrets or a secrets manager.

### 11. How do containers in Docker Compose talk to each other?
Compose puts the project's services on one network, where each service is reachable by its name. So the API connects to db:5432, not localhost, because localhost inside a container is that container. Published ports with host:container are only for reaching a container from the host.

### 12. What does depends_on do, and how do you wait for a database?
By default depends_on only orders startup: it waits until the other container has started, not until it is ready. I give the database a healthcheck, for Postgres pg_isready, and use depends_on with condition service_healthy. For one-off jobs like migrations I use service_completed_successfully. The app still retries its connection, because a database can go away later too.

### 13. Volumes vs bind mounts?
A named volume is storage managed by Docker that survives container removal; it's right for database data. A bind mount maps a host folder into the container; it's good for live reload of source code in development, but it ties the container to the host's file layout and permissions. Data written only to the container's writable layer is lost when the container is removed.

### 14. What are the main parts of a GitHub Actions workflow?
A YAML file in .github/workflows with triggers under on, and jobs that each run on a fresh runner given by runs-on. Jobs run in parallel unless needs makes one wait for another. A job's steps run in order and either use an action, pinned to a version, or run a shell command. Expressions in double braces read contexts such as github, matrix, secrets and steps.

### 15. How do you speed up CI pipelines?
Cache dependencies with setup-node's cache or actions/cache keyed on the lock file hash, with restore-keys as a fallback; cache Docker layers with the gha cache; run independent jobs in parallel and split slow test suites with a matrix; cancel outdated runs with a concurrency group; and run only what a change needs, for example with path filters.

### 16. How do you keep secrets and the GITHUB_TOKEN safe in Actions?
Set permissions to contents read at the top and grant more per job only when needed. Keep secrets in repository or environment secrets, pass them to scripts through env, never echo them, and remember that pull requests from forks get no secrets. Never interpolate untrusted input like a pull request title straight into a run script, because that allows script injection. Pin actions to a version or a commit SHA.

### 17. How would you build and push a Docker image in CI?
With docker/setup-buildx-action, docker/login-action to the registry (for GHCR the built-in GITHUB_TOKEN with packages write), docker/metadata-action for tags, and docker/build-push-action with the gha cache. I tag with the commit SHA, so the exact build can be deployed and rolled back, and pull requests build without pushing.

### 18. How do you add an approval gate before a production deploy?
With a GitHub environment named production that has required reviewers, deployment branch rules and its own secrets. The deploy job needs the test and build jobs, runs only for pushes to main or for release tags, and names the environment, so it waits for a reviewer's approval and only then receives the production secrets. A concurrency group per environment stops overlapping deploys.

### 19. Continuous integration vs continuous delivery vs continuous deployment?
Continuous integration merges small changes often and checks each one automatically with builds and tests. Continuous delivery keeps main always releasable, with a one-click or approved release. Continuous deployment goes further and releases every change that passes the pipeline automatically, with no manual step.

### 20. What are Pods, Deployments and Services in Kubernetes?
A Pod is the smallest unit: one or more containers sharing a network address and volumes; pods are disposable. A Deployment keeps a number of identical pods running and replaces them with rolling updates when the image changes. A Service gives a changing set of pods, selected by labels, one stable name and virtual IP and load-balances across the ready ones; an Ingress routes outside HTTP traffic to Services.

### 21. Liveness vs readiness probes?
Readiness says whether a pod can take traffic; when it fails, the pod is removed from the Service's endpoints but not restarted, so it's the place for dependency checks. Liveness says whether the process is stuck; when it fails, the container is restarted, so it must be cheap and never depend on the database, or a database outage restarts every pod. A startup probe protects slow starters.

### 22. How do you deploy without downtime, and roll back?
A rolling update that starts new instances, waits until they are ready, and only then stops old ones; in Kubernetes maxUnavailable 0 and a readiness probe. The app handles SIGTERM by finishing open requests before it exits, and database migrations stay backward compatible with the old version. Rolling back means deploying the previous image tag, for example kubectl rollout undo, which is why images are tagged with the commit SHA.
