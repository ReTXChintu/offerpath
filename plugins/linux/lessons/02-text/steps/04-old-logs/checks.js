const FILES = {
  'api/app.log': 0,
  'api/app-october.log': 30,
  'api/app-10-25.log': 12,
  'api/report october.log': 25,
  'api/catalog': 40,
  'nginx/access.log': 1,
  'nginx/access old.log': 60,
  'nginx/access.log.gz': 45,
  'db/dump-2026-09-01.sql': 66,
  'db/slow queries.log': 15.5,
};

export async function setup(m) {
  await m.sh(
    `cd /home/dev && mkdir -p archive/old.log archive/{api,nginx,db} && ${Object.entries(FILES)
      .map(([name, days]) => `echo x > 'archive/${name}' && touch -d '${days * 24} hours ago' 'archive/${name}'`)
      .join(' && ')} && echo keep > archive/old.log/readme.txt && touch -d '50 days ago' archive/old.log/readme.txt archive/old.log && chown -R dev:dev archive`,
  );
}

export default async function check(m, t) {
  const left = (await m.out('cd /home/dev/archive && find . -type f | sed "s|^./||" | sort')).split('\n');
  const old = (n) => n.endsWith('.log') && FILES[n] > 14;
  const still = left.filter(old);
  t.equal(still, [], 'The old .log files are gone', `Still there: ${still.join(', ')}.${still.some((n) => n.includes(' ')) ? ' Names with a space need a safe way to be passed on.' : ''}`);
  const lost = [...Object.keys(FILES).filter((n) => !old(n)), 'old.log/readme.txt'].filter((n) => !left.includes(n));
  t.equal(lost, [], 'Newer logs and all other files are still there', `Deleted by mistake: ${lost.join(', ')}.`);
}
