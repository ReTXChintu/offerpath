export default async function check(ctx, t) {
  const exported = await ctx.load('StatusSummary');
  const { StatusSummary } = exported;
  const { NgIf, NgForOf } = ctx.ng.common;
  t.ok(StatusSummary.ɵcmp?.standalone !== false, 'Other components can import StatusSummary directly', 'StatusSummary still belongs to a module (standalone: false).');
  if (StatusSummary.ɵcmp?.standalone === false) return;
  t.ok(!Object.values(exported).some((v) => v?.ɵmod), 'The module is gone', 'LegacyModule is still there.');
  const { signal } = ctx.ng.core;
  const applications = signal([
    { id: 1, company: 'Orbit', status: 'applied' },
    { id: 2, company: 'Gravity', status: 'offer' },
    { id: 3, company: 'Lumen', status: 'applied' },
  ]);
  const status = signal('applied');
  const opened = [];
  const view = await ctx.host(
    '<app-status-summary [applications]="applications()" [status]="status()" (opened)="heard($event)" />',
    { imports: [StatusSummary], props: { applications, status, heard: (id) => opened.push(id) } },
  );
  const page = () => [view.text('h2'), ...view.texts('li button'), ...view.texts('p')];
  t.equal(page(), ['applied: 2', 'Orbit', 'Lumen'], 'It shows the matching applications');
  await view.click(view.all('li button')[1]);
  t.equal(opened, [3], 'A click tells the parent the id');
  status.set('interview');
  await ctx.settle();
  t.equal(page(), ['interview: 0', 'None yet'], 'Another status without a match says None yet');
  applications.update((list) => [...list, { id: 4, company: 'Helix', status: 'interview' }]);
  await ctx.settle();
  t.equal(page(), ['interview: 1', 'Helix'], 'It follows a change of the list too');
  const inner = view.fixture.debugElement.query((d) => d.componentInstance instanceof StatusSummary).componentInstance;
  const isInput = (v) => typeof v === 'function' && ctx.ng.core.isSignal(v);
  t.ok(isInput(inner.applications) && isInput(inner.status), 'Both inputs are signal inputs', 'applications and status are still plain fields with @Input().');
  const deps = StatusSummary.ɵcmp.dependencies;
  const used = ((typeof deps === 'function' ? deps() : deps) ?? []).flatMap((d) => [d, ...(d?.ɵinj?.imports ?? [])]);
  t.ok(!used.includes(NgIf) && !used.includes(NgForOf), 'The template uses the built-in control flow', 'The template still uses *ngIf or *ngFor.');
}
