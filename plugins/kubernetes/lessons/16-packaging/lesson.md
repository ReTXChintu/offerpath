---
id: packaging
title: Kustomize and Helm
order: 16
minutes: 19
interviewWeight: 2
topics: [kubernetes, kustomize, helm, charts, overlays, templates, gitops]
---

## concept
The same app runs in test, staging and production with small differences: the tag, the number of replicas, a host name. Copying the YAML three times means three files that drift apart. Two tools solve it in different ways:

- **Kustomize** (built into `kubectl`: `kubectl apply -k`): plain YAML as a **base**, and **overlays** that change it. No templates.
- **Helm**: a **chart** is a set of **templates** with values, packaged with a version, so others can install it.

In this lab small versions of both render your files, and the result is applied to the simulated cluster. They cover the everyday features only.

## step kustomize
title: One base, one overlay
kind: code
lang: yaml
check: script
minutes: 8

### concept
A folder with a `kustomization.yaml` lists resources and changes:

```yaml
# overlays/staging/kustomization.yaml
resources: [../../base]          # start from the base
namespace: staging               # put everything there
images:
  - name: ghcr.io/acme/hello     # the image in the base…
    newTag: 2.0.1                # …gets this tag
replicas:
  - { name: hello, count: 2 }
configMapGenerator:
  - name: hello-config
    behavior: merge              # add to, or change, the base's values
    literals: [GREETING=hi]
patches:
  - path: memory.yaml            # a piece of a manifest, merged into the original
```

- A **patch** has the kind and the name, and only the fields that change. Lists of containers are merged **by the container's name**, so name the container.
- `configMapGenerator` adds a **hash of the content** to the ConfigMap's name and updates all references. A changed setting then causes a rollout.

The editor holds several files; each starts after a line `# ==== file: … ====`.

### interview
With Kustomize I keep a plain base and one overlay per environment that sets the namespace, the image tag, the replicas and small patches. It is built into kubectl and works well with GitOps, because the base stays valid YAML. The configMapGenerator puts a content hash into the name, so a config change triggers a rollout. The limit is logic: for conditions, loops or a package that others install, I'd use Helm.

### task
The base is ready, and works for development. Write the overlay for production, in `overlays/prod/kustomization.yaml`, and its patch `overlays/prod/resources.yaml`. **Don't change the base.** In production:

1. everything is in the namespace `prod`;
2. the image `ghcr.io/acme/api` has the tag **1.4.0**;
3. there are **3** replicas;
4. `LOG_LEVEL` is `warn`; the other setting keeps the value from the base;
5. the container `api` has a memory limit of **512Mi**; its request stays as it is.

### hints
1. The overlay starts with a path to the base, seen from its own folder. How many folders up is that?
2. The generator for the config has the same name as in the base, and must say that it merges.
3. The patch is a small Deployment: kind, name, and the way down to the container. Without the container's name, nobody knows which one you mean.

## step helm
title: Make the chart configurable
kind: code
lang: yaml
check: script
minutes: 8

### concept
A chart has `Chart.yaml` (name, version), `values.yaml` (the defaults) and `templates/`. Templates are text with actions in double braces:

```yaml
name: {{ .Release.Name }}-worker
image: "{{ .Values.image.name }}:{{ .Values.image.tag | default .Chart.AppVersion }}"
{{- if .Values.debug }}
args: ["--verbose"]
{{- end }}
env:
  {{- range $name, $value := .Values.env }}
  - name: {{ $name }}
    value: {{ $value | quote }}
  {{- end }}
resources:
  {{- toYaml .Values.resources | nindent 2 }}
```

- `.Values` are the defaults, with `-f prod.yaml` and `--set image.tag=2.0` on top. `.Release.Name` is the name the user chose.
- `{{-` removes the line break and the spaces before it.
- **`quote`** everything that must be a string: a tag of `1.10` or a value of `true` changes its type otherwise.
- `helm template` shows the result without a cluster; `helm upgrade --install` applies it, `helm rollback` goes back.

### interview
A Helm chart is a versioned package of templates with default values; each environment has its own values file. I quote strings, use toYaml with nindent for whole blocks, and check the output with helm template and helm lint in CI. Helm keeps the releases, so helm rollback works. The danger is over-templating: if every field is a value, the chart is harder to read than the YAML it replaced.

### task
The chart works, but everything in its template is fixed. Change `templates/deployment.yaml`, and `values.yaml` where needed:

1. the image tag comes from `image.tag`; when that is empty, it is the chart's `appVersion`;
2. `replicas` comes from `replicaCount`;
3. all entries of `env` become variables of the container, as strings;
4. the whole block `resources` comes from the values;
5. the Ingress is only rendered when `ingress.enabled` is true, with the host from `ingress.host`.

The defaults in `values.yaml` are the ones for development.

### hints
1. The examples in the concept show all the pieces: a default after a pipe, a loop over names and values, a block with its indentation, and a condition.
2. After a loop or a block, check the indentation of what comes out: the message shows the rendered line that isn't valid YAML.
3. If a value turns into a number or a boolean in the result, it needs quotes.

## step which-one
title: Which one, when?
kind: predict
minutes: 3
answer: 3

### concept
| | Kustomize | Helm |
|---|---|---|
| Idea | patch plain YAML | fill in templates |
| Good for | your own apps in a few environments | software that others install, with many options |
| Versions and packages | no: it is files in git | yes: charts with versions, in a registry |
| Logic (conditions, loops) | no | yes |
| Undo | git revert, or `kubectl rollout undo` | `helm rollback` |

They are often used together: Helm for third-party software, Kustomize for your own. With **GitOps** (Argo CD, Flux), a controller in the cluster renders either of them from git and keeps the cluster equal to it.

### interview
For our own services with a few environments I'd choose Kustomize: the YAML stays readable and there is nothing to learn on top. For software that many teams install with different options, Helm is better, because it has packages, versions and logic. Most third-party tools come as charts anyway, so in practice you use both, with Argo CD or Flux applying them from git.

### task
Your team wants to install Prometheus, a well-known monitoring system, and change a few settings. What is the usual way?

### choices
1. Copy its YAML from the documentation and edit it
2. Write your own Kustomize base for it
3. Write your own Helm chart for it
4. Install its official Helm chart with your own values file, pinned to a version

### why
The project's chart already has the many objects such a system needs, and options for the usual changes. Your repository only holds a small values file and the pinned version, and an upgrade is a new version number. A copy or a chart of your own means that you maintain all of it from then on.
