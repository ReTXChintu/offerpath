---
id: config
title: ConfigMaps and Secrets
order: 6
minutes: 18
interviewWeight: 3
topics: [kubernetes, configmap, secrets, environment variables, base64, encryption at rest]
---

## step configmap
title: Settings out of the Deployment
kind: code
lang: yaml
check: script
minutes: 6

### concept
The same image should run in every environment; only its settings differ. A **ConfigMap** holds those settings as text, and pods read them as variables or as files:

```yaml
apiVersion: v1
kind: ConfigMap
metadata: { name: hello-config }
data:
  GREETING: hello
  RETRIES: "3"            # every value is a string
---
# in a container:
envFrom:                  # all keys, as variables with the same names
  - configMapRef: { name: hello-config }
env:                      # or one key at a time
  - name: MAX_RETRIES
    valueFrom:
      configMapKeyRef: { name: hello-config, key: RETRIES }
```

`env` wins over `envFrom` when both set the same name. If the ConfigMap or the key doesn't exist, the container doesn't start: the pod shows `CreateContainerConfigError` until it does.

As a **volume**, every key becomes a file, which suits whole config files.

### interview
Configuration lives outside the image: a ConfigMap for normal settings, a Secret for credentials. I load them with envFrom, or key by key when names differ, and mount them as files when the app reads a config file. All values are strings, so numbers and booleans need quotes. A pod that refers to a missing ConfigMap doesn't start and shows CreateContainerConfigError.

### task
Three settings of the catalogue service are written into its Deployment. Move them into a ConfigMap named `catalogue-config`, and load **all** of them with one `envFrom`:

- `LOG_LEVEL` is info, `PAGE_SIZE` is 50, `SHOW_STOCK` is true.

Nothing about the settings should stay in the Deployment.

### hints
1. The ConfigMap is a second object in the same file: put a line with three dashes between the two.
2. If the message says that a number or a boolean can't become a string, think about how YAML reads that value.
3. In the container, the list of variables disappears. In its place comes a list of sources, with a reference to the ConfigMap by name.

## step secret
title: The password that didn't work
kind: code
lang: yaml
check: script
minutes: 6

### concept
A **Secret** looks like a ConfigMap, but its `data` is **base64**. Two ways to write it:

```yaml
kind: Secret
data:
  API_KEY: YWJjMTIz       # base64 of abc123
---
kind: Secret
stringData:
  API_KEY: abc123         # plain text; the API server encodes it for you
```

A classic trap: `echo "abc123" | base64` also encodes the **line break** that `echo` adds. The Secret then holds `abc123` plus a new line, everything looks right, and the login fails. `echo -n` avoids it, and `stringData` avoids the whole question.

A container reads one key with `secretKeyRef`, as with a ConfigMap. A later variable can use an earlier one: `value: "https://example.com/?key=$(API_KEY)"`.

Don't commit real Secrets to git: base64 is not encryption. Teams keep them in a vault and sync them (External Secrets), or commit them encrypted (Sealed Secrets, SOPS).

### interview
I keep credentials in a Secret and refer to them with secretKeyRef or a mounted file, never in the Deployment or the image. The data field is only base64, so it isn't safe to commit; I'd use an external secret manager synced into the cluster, or encrypted manifests. A common bug is a trailing newline from echo without -n: the value looks right and authentication fails.

### task
The database password was changed to `mug-4-you` last week, and the orders API can't log in any more: *password authentication failed*.

1. Fix the Secret `orders-db`, so that `DB_PASSWORD` is exactly that password.
2. The Deployment still has the old password in clear text inside `DATABASE_URL`. Read `DB_PASSWORD` from the Secret into a variable, and build the URL from it. The app needs `DATABASE_URL` to be `postgres://orders:<password>@db:5432/orders`.

### hints
1. Decode the value in the Secret and count the characters. What did the encoding command add at the end?
2. You can avoid base64: the concept shows a field that takes plain text.
3. Add a variable for the password before the URL, with its value coming from the Secret. The URL then mentions that variable by name, in the dollar and parentheses form.

## step config-change
title: The setting that didn't change
kind: predict
minutes: 3
answer: 2

### concept
A container gets its **environment variables** once, when it starts. Changing the ConfigMap afterwards changes nothing in a running process.

**Mounted files** are different: the kubelet updates them, after about a minute. (Not when the mount uses `subPath`.) The app still has to read the file again.

So a changed setting needs a new rollout:

- `kubectl rollout restart deployment/api` starts one by hand;
- better, let the change itself cause it: Kustomize adds a **hash of the content** to the ConfigMap's name, and Helm charts put a checksum of it into an annotation of the pod template. The template changes, so the Deployment rolls out, and can be rolled back.

### interview
Environment variables from a ConfigMap are fixed when the container starts, so an update needs a restart. I make the rollout automatic by putting a content hash in the ConfigMap's name with Kustomize, or a checksum annotation with Helm. That also makes a config change a real revision I can roll back. Mounted files are refreshed after a minute or so, but the application must reload them.

### task
A pod gets `LOG_LEVEL` through `envFrom` from a ConfigMap. You change the ConfigMap from `info` to `debug` and apply it. `kubectl get configmap` shows `debug`. What does the app log?

### choices
1. Debug lines, at once
2. Debug lines, after about a minute
3. Info only, until its pods are replaced
4. Nothing: the pods crash, because their ConfigMap changed

### why
The variables were copied into the process when it started. The update after a minute exists only for ConfigMaps mounted as **files**. `kubectl rollout restart` replaces the pods one by one, and the new ones start with `debug`.

## step not-encryption
title: What does a Secret protect?
kind: predict
minutes: 3
answer: 3

### concept
What a Secret gives you, compared with a ConfigMap:

- a **separate kind**, so RBAC rules can allow reading ConfigMaps and forbid reading Secrets;
- it isn't printed by `kubectl describe`, and nodes keep it in memory rather than on disk;
- only nodes that run a pod using it receive it.

What it does **not** give you by itself:

- **Encryption.** `data` is base64, which anyone can decode. In etcd, Secrets are stored unencrypted unless the cluster is configured with **encryption at rest** (managed clouds usually encrypt the disks, and offer a key of your own on top).
- Protection from people who can **create pods** in the namespace: a pod can mount any Secret there and print it.

### interview
A Secret is not encrypted by default, only base64-encoded. Its value is that it is a separate resource: I can lock it down with RBAC, and enable encryption at rest for etcd, ideally with a KMS key. I also remember that whoever may create pods in a namespace can read its Secrets through a pod, so namespaces are the real boundary. For stronger needs I use an external secret manager with rotation.

### task
A colleague says: "Our database password is in a Secret, so it is encrypted. We can commit the YAML to git." What is right?

### choices
1. That's correct: Kubernetes encrypts `data` with the cluster's key
2. It's fine if the repository is private and the Secret has the type `Opaque`
3. It's fine when they use `data` and not `stringData`
4. No: base64 can be decoded by anyone who sees the file

### why
`echo bXVn | base64 -d` is all it takes. The type `Opaque` only means "any keys", and `stringData` differs only in who does the encoding. A private repository still shows the password to everyone with access, forever, in the history. Encrypt the file (SOPS, Sealed Secrets) or keep the value in a secret manager and out of git.
