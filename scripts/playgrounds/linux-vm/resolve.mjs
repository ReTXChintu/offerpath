#!/usr/bin/env node
// Resolves the Debian packages of the Linux plugin's machine (PACKAGES below,
// with what they depend on) against one dated snapshot of Debian, and writes
// them with their sha256 to packages.json (committed). build-vm.mjs downloads
// exactly those. Run it again only to change the list or the snapshot.
//
//   node scripts/playgrounds/linux-vm/resolve.mjs
/* eslint-disable no-console -- a command-line script */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { REPO } from '../shared.mjs';

const here = dirname(fileURLToPath(import.meta.url));
/** Debian 12 "bookworm": the last Debian with an i386 kernel (the emulator is a 32-bit PC). */
export const SNAPSHOT = 'https://snapshot.debian.org/archive/debian/20261215T000000Z';
const PACKAGES = `
  gawk base-files base-passwd bash bsdutils coreutils dash debianutils diffutils dpkg findutils grep
  gzip hostname init-system-helpers usr-is-merged libc-bin login mount ncurses-base ncurses-bin perl-base sed
  sysvinit-utils tar util-linux util-linux-extra passwd debconf bsdextrautils adduser tzdata kmod e2fsprogs
  systemd systemd-sysv dbus procps psmisc lsof strace
  iproute2 iputils-ping curl bind9-dnsutils dnsmasq-base netcat-openbsd nftables
  nginx-light cron rsync openssh-server openssh-client sudo logrotate less tree bc jq
  linux-image-686
`
  .split(/\s+/)
  .filter(Boolean);
/** Dependencies the lab can do without (big, or never used here). */
const WITHOUT = new Set(
  `cdebconf usrmerge initramfs-tools linux-initramfs-tool dracut python3 perl ca-certificates publicsuffix
   libpam-systemd default-logind logind default-dbus-session-bus dbus-session-bus dbus-user-session
   exim4-daemon-light default-mta mail-transport-agent shared-mime-info
   firmware-linux-free apparmor media-types mime-support nginx-doc`
    .split(/\s+/)
    .filter(Boolean),
);

const cache = join(REPO, '.cache', 'linux-vm');
mkdirSync(cache, { recursive: true });

async function packagesIndex() {
  const file = join(cache, 'Packages.gz');
  const release = await (await fetch(`${SNAPSHOT}/dists/bookworm/InRelease`)).text();
  const wanted = /^ ([0-9a-f]{64})\s+\d+ main\/binary-i386\/Packages\.gz$/m.exec(release)[1];
  if (!existsSync(file)) {
    const res = await fetch(`${SNAPSHOT}/dists/bookworm/main/binary-i386/Packages.gz`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const sum = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (sum !== wanted) throw new Error(`Packages.gz: ${sum}, the Release file says ${wanted}`);
  return gunzipSync(readFileSync(file)).toString();
}

const byName = new Map();
const provides = new Map();
for (const block of (await packagesIndex()).split('\n\n')) {
  const f = {};
  for (const line of block.split('\n')) {
    const m = /^([A-Za-z0-9-]+): (.*)$/.exec(line);
    if (m) f[m[1]] = m[2];
  }
  if (!f.Package) continue;
  byName.set(f.Package, f);
  for (const p of (f.Provides ?? '')
    .split(',')
    .map((s) => s.trim().split(' ')[0])
    .filter(Boolean))
    if (!provides.has(p)) provides.set(p, f.Package);
}
const chosen = new Map();
const add = (name, why) => {
  if (WITHOUT.has(name) || chosen.has(name)) return;
  const f = byName.get(name) ?? byName.get(provides.get(name));
  if (!f) throw new Error(`No package ${name} (needed by ${why})`);
  if (chosen.has(f.Package)) return;
  if (!f.SHA256) throw new Error(`${f.Package} has no SHA256 in the index`);
  chosen.set(f.Package, { ...f, why });
  for (const dep of `${f['Pre-Depends'] ?? ''},${f.Depends ?? ''}`.split(',')) {
    const options = dep
      .split('|')
      .map((s) => s.trim().split(/[ :]/)[0])
      .filter(Boolean);
    if (!options.length || options.some((o) => WITHOUT.has(o))) continue;
    if (options.some((o) => chosen.has(o) || chosen.has(provides.get(o)))) continue;
    add(options[0], f.Package);
  }
};
for (const p of PACKAGES) add(p, 'the list');
const list = [...chosen.values()]
  .map((f) => ({
    name: f.Package,
    version: f.Version,
    file: f.Filename,
    size: Number(f.Size),
    sha256: f.SHA256,
  }))
  .sort((a, b) => a.name.localeCompare(b.name));
writeFileSync(
  join(here, 'packages.json'),
  JSON.stringify(
    { comment: 'Written by resolve.mjs.', snapshot: SNAPSHOT, packages: list },
    null,
    2,
  ) + '\n',
);
console.log(
  `${list.length} packages, ${(list.reduce((n, p) => n + p.size, 0) / 1e6).toFixed(1)} MB`,
);
for (const f of [...chosen.values()]
  .sort((a, b) => b['Installed-Size'] - a['Installed-Size'])
  .slice(0, 25))
  console.log(`${String(f['Installed-Size']).padStart(7)} KB  ${f.Package} (${f.why})`);
