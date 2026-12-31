// The kinds the lab's cluster runs. The pack holds the real schema of each one
// (deps/build-pack.mjs), and cluster.mjs models what it does.
export const KINDS = [
  { apiVersion: 'v1', kind: 'Namespace', plural: 'namespaces', short: 'namespace', namespaced: false },
  { apiVersion: 'v1', kind: 'Pod', plural: 'pods', short: 'pod', namespaced: true },
  { apiVersion: 'v1', kind: 'Service', plural: 'services', short: 'service', namespaced: true },
  { apiVersion: 'v1', kind: 'ConfigMap', plural: 'configmaps', short: 'configmap', namespaced: true },
  { apiVersion: 'v1', kind: 'Secret', plural: 'secrets', short: 'secret', namespaced: true },
  { apiVersion: 'v1', kind: 'ServiceAccount', plural: 'serviceaccounts', short: 'serviceaccount', namespaced: true },
  { apiVersion: 'v1', kind: 'PersistentVolumeClaim', plural: 'persistentvolumeclaims', short: 'persistentvolumeclaim', namespaced: true },
  { apiVersion: 'apps/v1', kind: 'Deployment', plural: 'deployments', short: 'deployment.apps', namespaced: true },
  { apiVersion: 'apps/v1', kind: 'ReplicaSet', plural: 'replicasets', short: 'replicaset.apps', namespaced: true },
  { apiVersion: 'apps/v1', kind: 'StatefulSet', plural: 'statefulsets', short: 'statefulset.apps', namespaced: true },
  { apiVersion: 'batch/v1', kind: 'Job', plural: 'jobs', short: 'job.batch', namespaced: true },
  { apiVersion: 'batch/v1', kind: 'CronJob', plural: 'cronjobs', short: 'cronjob.batch', namespaced: true },
  { apiVersion: 'autoscaling/v2', kind: 'HorizontalPodAutoscaler', plural: 'horizontalpodautoscalers', short: 'horizontalpodautoscaler.autoscaling', namespaced: true },
  { apiVersion: 'networking.k8s.io/v1', kind: 'Ingress', plural: 'ingresses', short: 'ingress.networking.k8s.io', namespaced: true },
  { apiVersion: 'policy/v1', kind: 'PodDisruptionBudget', plural: 'poddisruptionbudgets', short: 'poddisruptionbudget.policy', namespaced: true },
  { apiVersion: 'rbac.authorization.k8s.io/v1', kind: 'Role', plural: 'roles', short: 'role.rbac.authorization.k8s.io', namespaced: true },
  { apiVersion: 'rbac.authorization.k8s.io/v1', kind: 'RoleBinding', plural: 'rolebindings', short: 'rolebinding.rbac.authorization.k8s.io', namespaced: true },
  { apiVersion: 'rbac.authorization.k8s.io/v1', kind: 'ClusterRole', plural: 'clusterroles', short: 'clusterrole.rbac.authorization.k8s.io', namespaced: false },
  { apiVersion: 'rbac.authorization.k8s.io/v1', kind: 'ClusterRoleBinding', plural: 'clusterrolebindings', short: 'clusterrolebinding.rbac.authorization.k8s.io', namespaced: false },
];

export const kindInfo = (kind) => KINDS.find((k) => k.kind === kind);
export const groupOf = (apiVersion) => (apiVersion.includes('/') ? apiVersion.split('/')[0] : '');
