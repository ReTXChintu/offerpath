export default async function check(ctx, t) {
  const c = ctx.cluster({
    images: {
      'ghcr.io/acme/catalogue-export:3': {
        run: { ms: 4000, code: (a) => (a.write('/export/catalogue.json', '[{"sku":"mug"}]') ? 1 : 0), log: 'wrote /export/catalogue.json (1 product)' },
      },
      'ghcr.io/acme/shop:2.1.0': ctx.app({
        boot: (a) => (a.file('/data/catalogue.json') ? null : { code: 1, log: "Error: ENOENT: no such file or directory, open '/data/catalogue.json'" }),
      }),
    },
  });
  if (!ctx.apply(c)) return;
  if (!ctx.need('Pod', 'shop')) return;
  c.run(3000);
  ctx.show('kubectl get pods   # after 3 seconds', c.kubectl.get('Pod'));
  c.run(60_000);
  ctx.show('kubectl get pods   # after a minute', c.kubectl.get('Pod'));
  const pod = c.get('Pod', 'shop');
  const inits = pod.spec.initContainers ?? [];
  if (!t.ok(inits.some((i) => i.image === 'ghcr.io/acme/catalogue-export:3'), 'The export runs as an init container',
    pod.spec.containers.some((x) => /catalogue-export/.test(x.image)) ? 'The export is a normal container, so it starts at the same time as the app. List it under initContainers.' : 'Add the export image under initContainers.')) return;
  t.ok(inits.some((i) => i.name === 'export'), 'The init container is named export', `It is named ${inits[0].name}.`);
  const app = pod.status.containers.find((s) => s.spec.image.includes('/shop:'));
  if (!t.ok(app && c.isReady(pod), 'The app starts and stays up', app ? `The app’s log says: ${c.kubectl.logs(pod, { previous: true, container: app.name }).at(-1) ?? app.state.message ?? 'nothing yet'}. Do both containers mount the same volume, each at the folder its program uses?` : 'Keep the shop container.')) {
    if (app?.previousLogs) ctx.show('kubectl logs shop --previous', app.previousLogs);
    return;
  }
  t.equal(app.restarts, 0, 'It never had to restart', 'The app crashed before the file was there. The export must finish first.');
  const mounted = (pod.spec.volumes ?? []).find((v) => (app.spec.volumeMounts ?? []).some((m) => m.name === v.name));
  t.ok(mounted?.emptyDir, 'The shared volume is an emptyDir', 'Use an emptyDir volume: it lives as long as the pod.');
}
