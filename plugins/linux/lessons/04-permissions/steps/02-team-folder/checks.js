export async function setup(m) {
  await m.sh('groupadd finance; for u in alice bob; do useradd -m -s /bin/bash $u; done; usermod -aG finance alice; usermod -aG adm bob');
}

export default async function check(m, t) {
  const groups = async (u) => (await m.out(`id -nG ${u}`)).split(' ');
  const a = await groups('alice');
  const b = await groups('bob');
  t.ok(a.includes('reports') && b.includes('reports'), 'alice and bob are in the group reports', `alice: ${a.join(', ')}. bob: ${b.join(', ')}.`);
  t.ok(a.includes('finance') && b.includes('adm'), 'They still have their other groups', 'Somebody lost a group. usermod replaces the whole list unless you tell it to append.');
  const s = await m.stat('/srv/reports');
  if (!t.equal(s?.type, 'directory', '/srv/reports is a folder')) return;
  for (const u of ['alice', 'bob']) {
    const r = await m.sh(`echo draft > /srv/reports/${u}.txt && stat -c %G /srv/reports/${u}.txt`, { user: u });
    t.ok(r.code === 0, `${u} can create a file there`, `${r.err.trim()} (the folder is ${s.owner}:${s.group}, mode ${s.mode})`);
    if (r.code === 0) t.equal(r.out.trim(), 'reports', `${u}’s new file has the group reports`, `It has the group ${r.out.trim()}. New files take the folder’s group only when a special bit is set on the folder.`);
  }
  const other = await m.sh('ls /srv/reports', { user: 'deploy' });
  t.ok(other.code !== 0, 'Other users can’t list the folder', `The user deploy can: the mode is ${s.mode}.`);
}
