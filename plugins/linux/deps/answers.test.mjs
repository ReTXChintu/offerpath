// Wrong and alternative answers for the Linux lab, run on the real machine.
// `plugins:verify` proves that each solution passes and each starter fails;
// this proves that the checks judge the result and not the commands:
//   - another right way to get there is green;
//   - a typical mistake is red, on the check that is about it.
//
//   node scripts/playgrounds/build-packs.mjs linux --install
//   node --test plugins/linux/deps/answers.test.mjs
//
// An answer is the whole text of the editor, or a function that changes the
// step's own solution. Run it alone: a helper clears the plugin's runs/ folder.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { loadStep, startLab } from './lab.mjs';

const swap =
  (...changes) =>
  (solution) =>
    changes.reduce((text, [from, to]) => {
      assert.ok(text.includes(from), `the solution has no ${JSON.stringify(from)}`);
      return text.replace(from, () => to);
    }, solution);

/** key → { other: [[name, answer]], wrong: [[name, the red check's label, answer]] } */
const ANSWERS = {
  'files/tidy-up': {
    other: [
      ['dotglob, and cp -a with a dot', 'mkdir -p shop/releases/v2 shop/shared/{logs,config}\nshopt -s dotglob; mv incoming/* shop/releases/v2\ncp -a config/. shop/shared/config/'],
      ['rename the folder, make a new empty one', 'mkdir -p shop/releases shop/shared/logs; mv incoming shop/releases/v2; mkdir incoming; cp -r config shop/shared/'],
      ['find -exec', 'mkdir -p shop/releases/v2 shop/shared/logs\nfind incoming -mindepth 1 -maxdepth 1 -exec mv -t shop/releases/v2 {} +\ncp -r config shop/shared/config'],
    ],
    wrong: [
      ['the star leaves the dotfile', /\.env\.example came along/, 'mkdir -p shop/releases/v2 shop/shared/logs; mv incoming/* shop/releases/v2; cp -r config shop/shared/config'],
      ['one level too deep', /full copy/, 'mkdir -p shop/releases/v2 shop/shared/{logs,config}; mv incoming/* incoming/.e* shop/releases/v2; cp -r config shop/shared/config'],
      ['the config is moved', /original/, 'mkdir -p shop/releases/v2 shop/shared/logs; mv incoming/* incoming/.e* shop/releases/v2; mv config shop/shared/config'],
    ],
  },
  'files/switch-release': {
    other: [
      ['an absolute target, atomically', 'sudo ln -s /srv/shop/releases/2026-11-06 /srv/shop/next; sudo mv -T /srv/shop/next /srv/shop/current; sudo systemctl restart shop-api'],
      ['remove and make it again, as deploy', 'sudo -u deploy bash -c "cd /srv/shop && rm current && ln -s releases/2026-11-06 current"; sudo systemctl stop shop-api; sudo systemctl start shop-api'],
    ],
    wrong: [
      ['the link lands in the old folder', /old release is as it was/, 'sudo ln -s ../2026-11-06 /srv/shop/current; sudo systemctl restart shop-api'],
      ['no restart', /version 1\.5\.0/, 'sudo ln -sfn releases/2026-11-06 /srv/shop/current'],
    ],
  },
  'text/count-errors': {
    other: [
      ['awk', "awk '$9 >= 500 { n++ } END { print n }' access.log > errors.txt"],
      ['cut and grep', "cut -d' ' -f9 access.log | grep -c '^5' > errors.txt"],
      ['wc', "grep -E 'HTTP/1.1\" 5..' access.log | wc -l > errors.txt"],
    ],
    wrong: [
      ['only 500', /number is right/, "grep -c '\" 500 ' access.log > errors.txt"],
      ['any 5xx in the line', /number is right/, "grep -cE ' 5[0-9]{2}' access.log > errors.txt"],
      ['the lines instead of the number', /one number/, "grep -E '\" 5..' access.log > errors.txt"],
    ],
  },
  'text/top-clients': {
    other: [
      ['awk counts', "awk '{ n[$1]++ } END { for (i in n) print n[i], i }' access.log | sort -rn | head -3 > top.txt"],
      ['grep -o', "grep -oE '^[0-9.]+' access.log | sort | uniq -c | sort -k1,1nr | sed 3q | tee top.txt"],
    ],
    wrong: [
      ['uniq without sort', /three busiest/, "cut -d' ' -f1 access.log | uniq -c | sort -rn | head -3 > top.txt"],
      ['all clients', /three lines/, "cut -d' ' -f1 access.log | sort | uniq -c | sort -rn > top.txt"],
    ],
  },
  'text/slow-pages': {
    other: [['sort first, then awk in order', "awk '{ s[$7]+=$NF; n[$7]+=1 } END { for (k in s) print s[k]/n[k], k }' access.log | sort -k1,1gr | awk '{ printf \"%.3f %s\\n\", $1, $2 }' > slow.txt"]],
    wrong: [
      ['the sum', /averages/, "awk '{ s[$7]+=$NF } END { for (k in s) printf \"%.3f %s\\n\", s[k], k }' access.log | sort -rn > slow.txt"],
      ['not sorted', /slow to fast|slowest/, "awk '{ s[$7]+=$NF; n[$7]++ } END { for (k in s) printf \"%.3f %s\\n\", s[k]/n[k], k }' access.log | sort -k2 > slow.txt"],
    ],
  },
  'text/old-logs': {
    other: [
      ['xargs -0', "find archive -type f -name '*.log' -mtime +14 -print0 | xargs -0 rm --"],
      ['-exec', "find ~/archive -name '*.log' -type f -mtime +14 -exec rm {} \\;"],
    ],
    wrong: [
      ['xargs without -0', /old \.log files are gone/, "find archive -type f -name '*.log' -mtime +14 | xargs rm"],
      ['no age', /Newer logs/, "find archive -type f -name '*.log' -delete"],
      ['a folder that is called old.log', /Newer logs/, "find archive -name '*.log' -mtime +14 -exec rm -r {} +"],
    ],
  },
  'text/edit-config': {
    other: [
      ['awk to a new file', "awk -F= '$1==\"PORT\"{print \"PORT=8080\";next} $1==\"LOG_LEVEL\"{print \"LOG_LEVEL=warn\";next} {print}' app.env > new && mv new app.env"],
      ['two commands', 'sed -i "s|^PORT=3000$|PORT=8080|" app.env; sed -i "/^LOG_LEVEL=/c LOG_LEVEL=warn" app.env'],
    ],
    wrong: [
      ['no anchor', /Every other line/, "sed -i -e 's/PORT=.*/PORT=8080/' -e 's/^LOG_LEVEL=.*/LOG_LEVEL=warn/' app.env"],
      ['reading and writing the same file', /has content/, "sed 's/^PORT=.*/PORT=8080/' app.env > app.env"],
    ],
  },
  'shell/two-streams': {
    other: [['in one line', './check-stock 2>warnings.txt >stock.csv; echo "$?" >code.txt']],
    wrong: [
      ['the code of echo', /exit code/, './check-stock > stock.csv 2> warnings.txt\necho finished\necho $? > code.txt'],
      ['both in one file', /only|nothing else/, './check-stock > stock.csv 2>&1; echo $? > code.txt; touch warnings.txt'],
    ],
  },
  'shell/names-with-spaces': {
    other: [
      ['full paths need no --', 'for f in ~/photos/*.JPG; do mv "$f" "${f%JPG}jpg"; done'],
      ['find and bash', "find photos -name '*.JPG' -exec bash -c 'for f; do mv \"$f\" \"${f%.JPG}.jpg\"; done' _ {} +"],
      ['while read', 'cd photos; printf "%s\\0" *.JPG | while IFS= read -r -d "" f; do mv -- "$f" "$(basename -- "$f" .JPG).jpg"; done'],
    ],
    wrong: [
      ['the output of ls', /No name ends/, 'cd photos; for f in $(ls *.JPG); do mv -- $f ${f%.JPG}.jpg; done'],
      ['the first JPG in the name', /right new name/, 'cd photos; for f in *.JPG; do mv -- "$f" "${f/.JPG/.jpg}"; done'],
      ['the dash', /No name ends/, 'cd photos; for f in *.JPG; do mv "$f" "${f%.JPG}.jpg"; done'],
    ],
  },
  'permissions/who-may-read': {
    other: [['symbolic modes', 'sudo chgrp shop /etc/shop-api/secrets.env; sudo chmod u=rw,g=r,o= /etc/shop-api/secrets.env']],
    wrong: [
      ['readable for all', /No other user/, 'sudo chmod 644 /etc/shop-api/secrets.env'],
      ['the service owns it', /can’t change|root is the owner/, 'sudo chown shop /etc/shop-api/secrets.env'],
      ['777', /No other user/, 'sudo chmod 777 /etc/shop-api/secrets.env'],
    ],
  },
  'permissions/team-folder': {
    other: [['gpasswd and g+s', 'sudo groupadd reports; sudo gpasswd -a alice reports; sudo gpasswd -a bob reports; sudo install -d -g reports -m 770 /srv/reports; sudo chmod g+s /srv/reports']],
    wrong: [
      ['no setgid', /new file has the group/, swap(['2770', '770'])],
      ['usermod without -a', /other groups/, swap(['-aG reports alice', '-G reports alice'])],
      ['open for all', /can’t list/, swap(['2770', '2775'])],
    ],
  },
  'permissions/one-command': {
    other: [['sh -c, and mode 0440 by install', "sudo sh -c 'echo \"deploy ALL = NOPASSWD: /usr/bin/systemctl restart shop-api\" > /etc/sudoers.d/deploy; chmod 0440 /etc/sudoers.d/deploy'"]],
    wrong: [
      ['all of systemctl', /nothing else/, swap(['systemctl restart shop-api\'', "systemctl'"])],
      ['a typo', /rules are valid/, swap(['NOPASSWD:', 'NOPASSWORD'])],
      ['with a password', /without a password/, swap(['NOPASSWD: ', ''])],
    ],
  },
  'processes/stop-it-nicely': {
    other: [
      ['kill and a PID', 'kill "$(pgrep report-worker)"'],
      ['the lock has the PID; SIGTERM by name', 'kill -s TERM $(cat reports/report.lock)'],
    ],
    wrong: [
      ['-9', /report is complete/, 'pkill -9 report-worker'],
      ['both', /report-mailer/, 'pkill report'],
      ['-9 and the lock by hand', /report is complete/, 'pkill -9 report-worker; rm reports/report.lock'],
    ],
  },
  'processes/survive-logout': {
    other: [
      ['disown', '~/bin/import > ~/import.log 2>&1 &\necho $! > import.pid\ndisown -h %1'],
      ['setsid, then the PID from pgrep', "setsid ~/bin/import > ~/import.log 2>&1 < /dev/null &\nsleep 1\npgrep -f '^/bin/bash .*bin/import' > import.pid"],
    ],
    wrong: [
      ['only &', /after you log out/, '~/bin/import > ~/import.log 2>&1 &\necho $! > ~/import.pid'],
      ['no stderr', /errors are in import\.log/, 'nohup ~/bin/import > ~/import.log 2>/dev/null &\necho $! > ~/import.pid'],
    ],
  },
  'processes/zombies': {
    other: [['one pipeline, and stop and start', "ps -A -o ppid=,stat= | awk '$2 ~ /Z/ { print $1 }' | sort -u > parent.txt; sudo systemctl stop newsletter; sudo systemctl start newsletter"]],
    wrong: [
      ['killing the zombies', /no zombies/, "ps -eo stat,ppid | awk '/^Z/ { print $2; exit }' > parent.txt; sudo kill -9 $(ps -eo stat,pid | awk '/^Z/ { print $2 }')"],
      ['killing the parent', /runs again/, "ps -eo stat,ppid | awk '/^Z/ { print $2; exit }' > parent.txt; sudo kill $(cat parent.txt)"],
    ],
  },
  'processes/pid-one': {
    other: [['a trap that passes the signal on', '#!/bin/bash\nexport PORT=4000\n/srv/shop/current/bin/server &\npid=$!\ntrap \'kill -TERM "$pid"\' TERM\nwait "$pid"\nwait "$pid"\n']],
    wrong: [
      ['a trap that only leaves', /gets the SIGTERM/, "#!/bin/bash\nexport PORT=4000\ntrap 'exit 0' TERM\n/srv/shop/current/bin/server &\nwait\n"],
      ['another port', /port 4000/, '#!/bin/sh\nexec /srv/shop/current/bin/server\n'],
    ],
  },
  'systemd/it-will-not-start': {
    other: [['sed and start', "sudo sed -i '$a DATABASE_PASSWORD=\"lab-secret\"' /etc/shop-api/env; sudo systemctl reset-failed shop-api; sudo systemctl start shop-api; sudo systemctl restart shop-api"]],
    wrong: [['the setting is taken out', /still uses the database/, "sudo sed -i '/DATABASE_HOST/d' /etc/shop-api/env; sudo systemctl restart shop-api"]],
  },
  'systemd/write-a-unit': {
    other: [['always, 5s, network-online', swap(['on-failure', 'always'], ['RestartSec=5', 'RestartSec=5s'], ['After=network.target', 'Wants=network-online.target\nAfter=network-online.target'])]],
    wrong: [
      ['no restart', /After a crash/, swap(['Restart=on-failure\n', ''])],
      ['no pause', /waits 5 seconds/, swap(['RestartSec=5\n', ''])],
      ['root', /user worker/, swap(['User=worker\n', ''])],
      ['no [Install]', /at boot/, swap(['[Install]\nWantedBy=multi-user.target\n', ''])],
      ['a shell line in ExecStart', /variables|worker runs/, swap(['EnvironmentFile=/etc/worker.env\nExecStart=/opt/worker/run', 'ExecStart=. /etc/worker.env && /opt/worker/run'])],
    ],
  },
  'systemd/search-the-journal': {
    other: [['only the messages, short times', 'journalctl -qu payments -p 3 -S 11:00 -U 12:00 -o cat > payment-errors.txt']],
    wrong: [
      ['grep for error', /All error messages/, "journalctl -u payments --since 11:00 --until 12:00 | grep -i error > payment-errors.txt"],
      ['only err, not worse', /All error messages/, 'journalctl -u payments -p err..err --since 11:00 --until 12:00 > payment-errors.txt'],
      ['no end', /No other messages/, 'journalctl -u payments -p err --since 11:00 > payment-errors.txt'],
    ],
  },
  'systemd/killed-for-memory': {
    wrong: [
      ['no reload', /limit in force/, swap(['sudo systemctl daemon-reload\n', ''], ['MemoryMax=80M', 'MemoryMax=80M'])],
      ['the package’s file', /unit file is unchanged/, "sudo sed -i 's/20M/80M/' /usr/lib/systemd/system/thumbs.service; sudo systemctl daemon-reload; sudo systemctl restart thumbs"],
      ['no limit', /limit in force/, swap(['MemoryMax=80M', 'MemoryMax=infinity'])],
    ],
  },
  'resources/disk-full': {
    other: [['truncate', 'sudo truncate -s 0 /var/log/importer/trace.log.1']],
    wrong: [
      ['the backup', /backup is still there/, 'sudo rm /var/backups/shop/*'],
      ['the orders', /old orders/, 'sudo rm /var/log/importer/trace.log.1; sudo truncate -s 0 /var/lib/shop-api/orders.jsonl'],
    ],
  },
  'resources/space-that-is-not-there': {
    other: [['truncate through /proc', "sudo truncate -s 0 /proc/$(pgrep -x importer)/fd/3"]],
    wrong: [['the process is only killed', /importer is running/, 'sudo pkill -x importer']],
  },
  'network/who-has-the-port': {
    other: [['fuser', 'sudo fuser -k -TERM 3000/tcp; sleep 1; sudo systemctl start shop-api']],
    wrong: [['only a restart', /Port 3000|is running/, 'sudo systemctl restart shop-api; sleep 2']],
  },
  'network/four-connections': {
    other: [['another order and a colon', "printf '%s\\n' 'cache-1:6379 unknown-host' 'db-1:27017 refused' 'db-1:6379 timeout' 'db-1:5432 open' > report.txt"]],
    wrong: [['two swapped', /db-1 6379 is right/, "printf '%s\\n' 'db-1 5432 open' 'db-1 6379 refused' 'db-1 27017 timeout' 'cache-1 6379 unknown-host' > report.txt"]],
  },
  'network/only-from-here': {
    wrong: [
      ['only the private address', /through nginx/, swap(['0.0.0.0', '10.0.0.10'])],
      ['no restart', /backup-1 reaches/, swap(['sudo systemctl restart shop-api\n', ''])],
    ],
  },
  'ssh/let-a-key-in': {
    wrong: [['the old key is replaced', /colleague/, swap(['tee -a', 'tee'])]],
  },
  'ssh/ssh-config': {
    other: [['two full blocks', 'Host backup\n  HostName backup-1.internal\n  User deploy\n  IdentityFile /home/dev/.ssh/backup_key\n  IdentitiesOnly yes\nHost files\n  HostName files.internal\n  User deploy\n  IdentityFile ~/.ssh/backup_key\n  IdentitiesOnly yes\n']],
    wrong: [
      ['the other keys are offered too', /only the key/, swap(['    IdentitiesOnly yes\n', ''])],
      ['Host * first wins', /as deploy/, (s) => `Host *\n    User dev\n\n${s}`],
    ],
  },
  'ssh/mirror-a-folder': {
    wrong: [
      ['no slash', /no folder site inside site/, swap(['uploads.keep site/ backup', 'uploads.keep site backup'])],
      ['no --delete', /deleted page/, 'rsync -a --exclude node_modules --exclude .env site/ backup:/srv/backups/site/'],
      ['uploads.keep is deleted', /uploads\.keep survived/, 'rsync -a --delete --exclude node_modules --exclude .env site/ backup:/srv/backups/site/'],
    ],
  },
  'environment/nightly-backup': {
    other: [['PATH in the command', "echo '30 2 * * * PATH=/usr/local/bin:$PATH bin/backup >>backup.log 2>&1' | crontab -"]],
    wrong: [
      ['no PATH', /there is a backup/, "echo '30 2 * * * /home/dev/bin/backup >> /home/dev/backup.log 2>&1' | crontab -"],
      ['the wrong order of redirects', /errors are in/, "printf 'PATH=/usr/local/bin:/usr/bin:/bin\\n30 2 * * * /home/dev/bin/backup 2>&1 >> /home/dev/backup.log\\n' | crontab -"],
      ['minute and hour swapped', /there is a backup/, "printf 'PATH=/usr/local/bin:/usr/bin:/bin\\n2 30 * * * /home/dev/bin/backup >> /home/dev/backup.log 2>&1\\n' | crontab -; printf 'PATH=/usr/local/bin:/usr/bin:/bin\\n30 3 * * * /home/dev/bin/backup >> /home/dev/backup.log 2>&1\\n' | crontab -"],
    ],
  },
  'scripts/stop-at-the-first-error': {
    other: [['checks by hand', '#!/bin/bash\npublic=/home/dev/public\n: "${VERSION:?set VERSION}"\ncd /home/dev/build || exit 1\n./compile > /tmp/app || exit 1\ngzip -c /tmp/app > "$public/app.gz.new" && mv "$public/app.gz.new" "$public/app.gz" || exit 1\necho "version $VERSION published" >> "$public/history.log"\n']],
    wrong: [
      ['no pipefail', /build fails/, swap(['set -euo pipefail', 'set -eu'])],
      ['no -u', /VERSION is not set/, swap(['set -euo pipefail', 'set -eo pipefail'])],
      ['no -e', /folder is missing|build fails/, swap(['set -euo pipefail', 'set -uo pipefail'])],
    ],
  },
  'scripts/arguments-and-cleanup': {
    other: [['a case, a subshell and no function', `#!/bin/bash
case $# in 1|2) ;; *) echo "Usage: archive.sh folder [target]" >&2; exit 2;; esac
dir=\${1%/}; [[ -d $dir ]] || { echo "$dir?" >&2; exit 1; }
out=\${2:-~/archive}; t=$(mktemp -d); trap 'rm -rf -- "$t"' EXIT
n=\${dir##*/}
(cd -- "$dir/.." && tar -czf "$t/a" -- "$n") || exit 4
mkdir -p -- "$out" && mv -- "$t/a" "$out/$n.tar.gz" && printf '%s\\n' "$out/$n.tar.gz"
`]],
    wrong: [
      ['no trap', /no temporary file is left/, swap(['trap \'rm -rf "$tmp"\' EXIT\n', ''])],
      ['usage on stdout', /usage on stderr/, swap(['[target]" >&2', '[target]"'])],
      ['directly into the target', /half-written/, swap(['tar -czf "$tmp/$name.tar.gz"', 'mkdir -p "$target"; tar -czf "$target/$name.tar.gz"'], ['mv "$tmp/$name.tar.gz" "$target/"\n', ''])],
      ['no quotes', /Spaces in names/, swap(['"$(dirname "$folder")" "$name"', '$(dirname $folder) $name'])],
    ],
  },
  'scripts/repair-the-script': {
    other: [['ls -r is fine for dates with mapfile', `#!/bin/bash
set -eu
cd "$1"; keep=\${2:-3}; live=$(readlink current)
mapfile -t all < <(find . -mindepth 1 -maxdepth 1 -type d -printf '%f\\n' | sort -r)
for r in "\${all[@]:$keep}"; do [ "$r" = "$live" ] || rm -rf -- "./$r"; done
`]],
    wrong: [
      ['cd is not checked', /deleted anywhere|exit code is not 0/, swap(['set -euo pipefail\n', ''])],
      ['the live one is deleted', /live release stays/, swap(['if [ "$PWD/$r" != "$live" ]; then', 'if true; then'])],
      ['sorted by time', /newest three/, swap(['for r in */; do', 'readarray -t t < <(ls -tr); for r in "${t[@]}"; do'])],
    ],
  },
  'nginx/assets-and-app': {
    other: [['alias, add_header-free, regex redirect', swap(['root /srv/shop/public;\n        expires 30d;', 'alias /srv/shop/public/assets/;\n        expires 720h;'], ['location = /old-orders {\n        return 301 /orders;', 'location ^~ /old-orders {\n        return 301 http://$host/orders;'], ['$proxy_add_x_forwarded_for', '$remote_addr'])]],
    wrong: [
      ['root with the folder twice', /assets\/app\.js comes/, swap(['root /srv/shop/public;', 'root /srv/shop/public/assets;'])],
      ['alias of the parent', /assets\/app\.js comes/, swap(['root /srv/shop/public;', 'alias /srv/shop/public/;'])],
      ['302', /with 301/, swap(['return 301', 'return 302'])],
      ['a missing semicolon', /nginx -t/, swap(['expires 30d;', 'expires 30d'])],
      ['no client address', /client’s address/, swap(['        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n', ''])],
    ],
  },
  'stories/after-the-hardening': {
    other: [['only x for others', 'sudo chmod o+x /srv/shop/releases; sudo systemctl reset-failed shop-api; sudo systemctl restart shop-api']],
    wrong: [['777 for everything', /Only deploy/, 'sudo chmod -R 777 /srv/shop; sudo systemctl restart shop-api']],
  },
  'stories/only-the-orders': {
    other: [['the group may write', 'sudo chgrp shop /var/lib/shop-api/orders.jsonl; sudo chmod 664 /var/lib/shop-api/orders.jsonl']],
    wrong: [
      ['666', /Not everyone/, 'sudo chmod 666 /var/lib/shop-api/orders.jsonl'],
      ['a new empty file', /restored orders/, 'sudo rm /var/lib/shop-api/orders.jsonl'],
    ],
  },
  'project/log-report': {
    other: [['small pipelines', `#!/bin/bash
[ $# -eq 1 ] || { echo 'usage: report.sh <log>' >&2; exit 2; }
[ -r "$1" ] || { echo "no $1" >&2; exit 1; }
n=$(wc -l < "$1"); bad=$(cut -d' ' -f9 "$1" | grep -c '^5')
echo "requests: $n"
echo "errors: $bad ($(awk -v b="$bad" -v n="$n" 'BEGIN { if (n > 0) b = 100 * b / n; printf "%.1f", b }')%)"
[ "$n" -gt 0 ] || exit 0
echo "slowest: $(awk '{ print $NF, $7 }' "$1" | sort -s -k1,1gr | head -1)"
echo 'top errors:'
awk '$9 ~ /^5/ { print $7 }' "$1" | sort | uniq -c | sort -rn | head -3 | awk '{ print $1, $2 }'
[ $((bad * 20)) -le "$n" ] || exit 3
`]],
    wrong: [
      ['a text comparison of the times', /numbers are right|exit code/, swap(['errors * 100 > requests * 5', 'errors > 5'])],
      ['no care for an empty log', /empty log/, swap(['if [ "$requests" -eq 0 ]; then\n  exit 0\nfi\n', ''])],
      ['4xx counted', /numbers are right/, swap(['$9 >= 500 && $9 <= 599 { errors++ }', '$9 >= 400 { errors++ }'])],
    ],
  },
  'project/deploy-with-rollback': {
    wrong: [
      ['no reset of the start limit', /crashes: the old version is live/, swap(['  sudo systemctl reset-failed shop-api || true\n', ''])],
      ['no tidying up', /three newest/, swap(['sudo rm -rf "${releases[i]:?}"', ':'])],
      ['it is happy with any answer', /answers with errors/, swap(['curl -sf -m 2', 'curl -s -m 2'])],
    ],
  },
};

let lab;
before(async () => {
  lab = await startLab();
});
after(() => lab.stop());

const reds = (r) => r.checks.filter((c) => !c.ok);
const only = process.env.LAB_ONLY;

for (const [key, { other = [], wrong = [] }] of Object.entries(ANSWERS)) {
  if (only && !key.startsWith(only)) continue;
  describe(key, () => {
    const step = loadStep(key);
    const text = (answer) => (typeof answer === 'function' ? answer(step.solution) : answer);
    for (const [name, answer] of other)
      it(`also right: ${name}`, async () => {
        const r = await lab.run(step, text(answer));
        assert.deepEqual(reds(r).map((c) => `${c.label}: ${c.message}`), [], r.output.map((o) => o.text).join('\n'));
      });
    for (const [name, label, answer] of wrong)
      it(`wrong: ${name}`, async () => {
        const r = await lab.run(step, text(answer));
        const red = reds(r).map((c) => c.label);
        assert.ok(red.some((l) => label.test(l)), `Red were: ${red.join(' | ') || 'none'}\n${r.output.map((o) => o.text).join('\n')}`);
      });
  });
}
