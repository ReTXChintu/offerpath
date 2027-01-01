// Tests for the Linux plugin's machine and harness through the real Node helper:
//
//   node scripts/playgrounds/build-packs.mjs linux --install
//   node --test plugins/linux/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.) What the
// lessons and their predict steps say about Linux is asserted here on the real
// system. Run it alone: a helper clears the plugin's runs/ folder.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { root, startLab } from './lab.mjs';

let lab;
before(async () => {
  lab = await startLab();
});
after(() => lab.stop());

const run = (code, checks = 'export default async (m, t) => { t.pass("done"); };') =>
  lab.run({ id: 'x', key: 'x/x', title: 'x', check: 'script', starter: '', solution: '', checks, extra: {} }, code);
const screen = (r) => r.output.map((o) => o.text).join('\n');
const reds = (r) => r.checks.filter((c) => !c.ok).map((c) => `${c.label}: ${c.message}`);
/** What the learner's lines print, without the prompts and the lines themselves. */
const prints = async (code) => {
  const r = await run(code, "export default async (m, t) => { t.info('said', JSON.stringify(m.lines.map((l) => [l.code, l.out]))); };");
  assert.deepEqual(reds(r), []);
  return JSON.parse(r.checks[0].info);
};

describe('the terminal', () => {
  it('types line by line into a real interactive bash, with prompts and exit codes', async () => {
    const r = await run('cd /etc\ncat hostname\nfor i in 1 2\ndo echo "n $i"\ndone\nls nope\nfalse');
    assert.equal(
      screen(r),
      [
        'dev@web-1:~$ cd /etc',
        'dev@web-1:/etc$ cat hostname',
        'web-1',
        'dev@web-1:/etc$ for i in 1 2',
        '> do echo "n $i"',
        '> done',
        'n 1',
        'n 2',
        'dev@web-1:/etc$ ls nope',
        "ls: cannot access 'nope': No such file or directory",
        'dev@web-1:/etc$ false',
      ].join('\n'),
    );
  });
  it('has job control and keeps background jobs', async () => {
    const out = (await prints('sleep 100 &\njobs\nkill %1\nsleep 1\necho next')).map((l) => l[1]).join('');
    assert.match(out, /^\[1\] \d+\n\[1\]\+ {2}Running +sleep 100 &\n/);
    assert.match(out, /\[1\]\+ {2}Terminated +sleep 100/);
  });
  it('ends a program quietly when its reader has gone (head)', async () => {
    assert.deepEqual(await prints('seq 200000 | sort -n | head -1'), [['0', '1\n']]);
  });
  it('says when a command is not complete', async () => {
    assert.match(reds(await run('echo "never closed\nls')).join(), /Every command is complete: .*open quote/);
  });
  it('stops a command that waits for input, and says which', async () => {
    assert.match(reds(await run('echo a\ncat\necho b')).join(), /`cat` was still running after 5 minutes of the machine's time.*wait for input/);
  });
  it('stops an endless loop, and the next check has a good machine', async () => {
    assert.match(reds(await run('while true; do :; done')).join(), /still busy.*loop that never ends/);
    assert.deepEqual(await prints('whoami'), [['0', 'dev\n']]);
  });
  it('stops an endless loop in the learner’s file too', async () => {
    const r = await run('#!/bin/bash\nwhile true; do :; done\n', "export const lab = { file: '/home/dev/x.sh' };\nexport default async (m, t) => { await m.run(); t.pass('no'); };");
    assert.match(reds(r).join(), /still busy/);
  });
  it('goes on when the learner leaves the shell', async () => {
    const r = await run('echo a > a\nexit 3\necho b > b', "export default async (m, t) => { t.equal([await m.read('/home/dev/a'), await m.exists('/home/dev/b'), m.lines.at(-1).code], ['a\\n', false, 'gone:3'], 'ended'); };");
    assert.deepEqual(reds(r), []);
  });
});

describe('the machine', () => {
  it('is thrown away after a check, whatever was done to it', async () => {
    const r = await run('sudo rm -rf --no-preserve-root /usr /etc /home 2>/dev/null\nls /');
    assert.ok(r.checks.length);
    await run('sudo kill -9 -1; sudo systemctl poweroff --force --force');
    assert.deepEqual(await prints('ls -m /home; systemctl is-active nginx shop-api ssh cron; curl -s http://localhost/health'), [
      ['0', 'deploy, dev\nactive\nactive\nactive\nactive\n{"status":"ok","version":"1.4.0"}\n'],
    ]);
  });
  it('forgets what was written to its disk', async () => {
    await run('sudo useradd zoe; for i in $(seq 300); do echo x > f$i; done; sync');
    const [[, out]] = await prints("sudo sh -c 'echo 3 > /proc/sys/vm/drop_caches'; id zoe; ls ~ | wc -l");
    assert.match(out, /id: ‘?'?zoe'?’?: no such user\n0\n/);
  });
  it('has no way out: no network card, no name of the internet, one disk', async () => {
    const out = (await prints('ls -1 /sys/class/net; ls /sys/block | grep -v loop\ncurl -sS -m 5 http://example.com\ncurl -sS -m 5 http://93.184.215.14\nmount | grep -cE "9p|fuse|cifs|nfs"')).map((l) => l[1]);
    // eth0 is one end of a cable inside the machine (a veth pair), not a card.
    assert.equal(out[0], 'eth0\nlo\nsda\n');
    assert.match(out[1], /Could not resolve host: example.com/);
    assert.match(out[2], /curl: \((7|28)\)/);
    assert.equal(out[3], '0\n');
  });
  it('always wakes up at the same moment, and sleeping costs nothing', async () => {
    const started = Date.now();
    const [[, out]] = await prints('date +%FT%H:%M; sleep 280; date +%FT%H:%M');
    assert.equal(out, '2026-11-06T09:15\n2026-11-06T09:19\n');
    assert.ok(Date.now() - started < 60_000, `it took ${Date.now() - started} ms`);
  });
  it('takes and gives back long and odd files', async () => {
    const r = await run(
      'true',
      `export default async (m, t) => {
        const long = Array.from({ length: 9000 }, (_, i) => 'line ' + i + ' ✓ é').join('\\n');
        await m.put('/home/dev/a folder/50% off.txt', long, { mode: '640' });
        t.ok((await m.read('/home/dev/a folder/50% off.txt')) === long, 'the same text');
        const s = await m.stat('/home/dev/a folder/50% off.txt');
        t.equal([s.type, s.mode, s.owner], ['file', '640', 'dev'], 'its rights');
        t.equal((await m.stat('/home/dev/a folder')).owner, 'dev', 'the new folder is dev’s');
        t.equal(await m.read('/nope'), null, 'no file');
        t.equal(await m.sh('echo out; echo err >&2; exit 7'), { code: 7, out: 'out\\n', err: 'err\\n' }, 'a script');
        t.equal((await m.sh('sleep 50', { seconds: 5 })).code, 'timeout', 'a time limit');
      };`,
    );
    assert.deepEqual(reds(r), []);
  });
  it('leaves no process behind when the helper stops', async () => {
    const own = await startLab({ clean: false });
    await own.run({ id: 'x', key: 'x/x', checks: '', extra: {} }, 'true');
    const hosts = () =>
      process.platform === 'win32'
        ? spawnSync('powershell', ['-NoProfile', '-Command', "(Get-CimInstance Win32_Process -Filter \"name='node.exe'\").CommandLine"], { encoding: 'utf8' }).stdout
        : spawnSync('ps', ['-eo', 'args'], { encoding: 'utf8' }).stdout;
    const mine = (text) => text.split('\n').filter((l) => l.includes(join('linux', 'harness', 'host.mjs')) && l.includes(root)).length;
    const during = mine(hosts());
    await own.stop();
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(mine(hosts()), during - 1);
  });
});

describe('what the lessons say', () => {
  it('links (files/links)', async () => {
    const out = (await prints('echo one > report.txt\nln report.txt hard.txt\nln -s report.txt soft.txt\nrm report.txt\ncat hard.txt\ncat soft.txt')).map((l) => l[1]);
    assert.deepEqual(out.slice(-2), ['one\n', 'cat: soft.txt: No such file or directory\n']);
  });
  it('the star and dotfiles; ln -s into an existing link (files)', async () => {
    const out = (await prints('mkdir d a b; touch d/.x d/y; echo d/*\nln -s a current; ln -s b current; ls a; readlink current\nln -sfn b current; readlink current')).map((l) => l[1]);
    assert.deepEqual(out, ['d/y\n', 'b\na\n', 'b\n']);
  });
  it('the order of redirects (shell/redirect-order)', async () => {
    const out = (await prints('ls /etc/hostname /nope 2>&1 > out.txt\ncat out.txt\nls /etc/hostname /nope > out.txt 2>&1\nwc -l < out.txt')).map((l) => l[1]);
    assert.deepEqual(out, ["ls: cannot access '/nope': No such file or directory\n", '/etc/hostname\n', '', '2\n']);
  });
  it('word splitting (shell/word-splitting)', async () => {
    const out = (await prints('touch report.txt old "old report.txt"\nfile="old report.txt"\nrm $file\nls')).at(-1)[1];
    assert.match(out, /^'?old report\.txt'?\n$/);
  });
  it('parameter expansion, as in the table (shell/names-with-spaces)', async () => {
    const [, [, out]] = await prints('f="/tmp/a b.tar.gz"\nprintf "%s\\n" "${f##*/}" "${f%.gz}" "${f%%.*}" "${nope:-none}"');
    assert.equal(out, 'a b.tar.gz\n/tmp/a b.tar\n/tmp/a b\nnone\n');
  });
  it('exit codes 126, 127, 137, 143 and grep’s (shell/two-streams)', async () => {
    const codes = (await prints("nope\n/etc/hostname\nbash -c 'kill -9 $$'\nbash -c 'kill $$'\ngrep -q zzz /etc/hostname\ngrep -q x /nope\nfalse | true")).map((l) => l[0]);
    assert.deepEqual(codes, ['127', '126', '137', '143', '1', '2', '0']);
  });
  it('who sees a variable (environment/who-sees-the-variable)', async () => {
    const out = (await prints("echo 'echo \"port: ${PORT:-none}\"' > show.sh; chmod +x show.sh\nPORT=3000\n./show.sh\nPORT=4000 ./show.sh\n./show.sh")).slice(2).map((l) => l[1]);
    assert.deepEqual(out, ['port: none\n', 'port: 4000\n', 'port: none\n']);
  });
  it('the gaps of set -e (scripts/stop-at-the-first-error)', async () => {
    const [[, out]] = await prints(
      `bash -c 'set -e; if false; then :; fi; false || true; f() { false; echo "went on"; }; f || true; g() { local x=$(false); echo "hidden"; }; g; echo end; false; echo never'`,
    );
    assert.equal(out, 'went on\nhidden\nend\n');
  });
  it('an empty variable in [ ] is an error that a script ignores (scripts/repair-the-script)', async () => {
    const [[, out]] = await prints(`bash -c 'if [ $x = "" ]; then echo empty; fi; echo on'`);
    assert.match(out, /\[: =: unary operator expected\non\n/);
  });
  it('a regular expression wins over a prefix in nginx, and ^~ stops that (nginx/which-location)', async () => {
    const conf = (mark) => `server { listen 8080; location / { return 200 A; } location ${mark}/assets/ { return 200 B; } location ~* \\.(png|jpg)$ { return 200 C; } }`;
    const r = await run(
      'true',
      `export default async (m, t) => {
        for (const [mark, want] of [['', 'C'], ['^~ ', 'B']]) {
          await m.put('/etc/nginx/conf.d/x.conf', ${JSON.stringify(conf('MARK'))}.replace('MARK', mark), { owner: 'root' });
          await m.sh('systemctl reload nginx; sleep 1');
          t.equal(await m.out('curl -s http://localhost:8080/assets/logo.png'), want, 'with ' + mark);
        }
      };`,
    );
    assert.deepEqual(reds(r), []);
  });
  it('sudo and redirects; a sudoers file with a dot is skipped (permissions/one-command)', async () => {
    const out = (await prints("sudo echo x > /etc/file\necho x | sudo tee /etc/file\necho 'deploy ALL=(root) NOPASSWD: ALL' | sudo tee /etc/sudoers.d/deploy.conf\nsudo -u deploy sudo -n true")).map((l) => l[1]);
    assert.match(out[0], /\/etc\/file: Permission denied/);
    assert.equal(out[1], 'x\n');
    assert.match(out[3], /a password is required/);
  });
  it('inodes: the same words as a full disk (resources/inodes)', async () => {
    const out = (await prints('sudo mount -t tmpfs -o nr_inodes=5,size=10m tmpfs /mnt\nsudo touch /mnt/{1..9}\ndf -h /mnt | tail -1; df -i /mnt | tail -1')).map((l) => l[1]);
    assert.match(out[1], /touch: cannot touch '\/mnt\/\d': No space left on device/);
    assert.match(out[2], / 0% \/mnt\n.* 0 +100% \/mnt/);
  });
  it('rsync’s slash at the end (ssh/mirror-a-folder)', async () => {
    const [[, out]] = await prints('mkdir -p site a b; touch site/x; rsync -a site/ a/; rsync -a site b/; find a b -type f');
    assert.equal(out, 'a/x\nb/site/x\n');
  });
  it('systemd’s codes 203 and 217, and the start limit (stories, project)', async () => {
    const r = await run(
      'true',
      `export default async (m, t) => {
        const unit = async (body) => {
          await m.put('/etc/systemd/system/x.service', '[Service]\\n' + body, { owner: 'root' });
          await m.sh('systemctl daemon-reload; systemctl reset-failed x; systemctl start x; sleep 1');
          return m.out('systemctl show -p ExecMainStatus --value x');
        };
        t.equal(await unit('ExecStart=/etc/hostname\\n'), '203', 'not executable');
        t.equal(await unit('User=nobody-here\\nExecStart=/bin/true\\n'), '217', 'no such user');
        await unit('ExecStart=/bin/false\\nRestart=always\\nRestartSec=0\\n');
        await m.sh('sleep 3');
        const again = await m.sh('systemctl restart x');
        t.ok(again.code !== 0 && /repeated too quickly/.test(await m.out('journalctl -u x --no-pager -n 20')), 'refused after a crash loop');
        t.equal((await m.sh('systemctl reset-failed x; systemctl restart x')).code, 0, 'allowed after reset-failed');
      };`,
    );
    assert.deepEqual(reds(r), []);
  });
});
