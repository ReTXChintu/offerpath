// Builds the Linux plugin's machine: a Debian 12 disk image and the state of a
// computer that has just finished starting from it. Called by the plugin's
// pack build (plugins/linux/deps/build-pack.mjs), or on its own while working
// on the machine:
//
//   node scripts/playgrounds/linux-vm/build-vm.mjs <v86 package folder> <folder to write to> [--fresh]
//
// 1. The pinned packages (packages.json) become one root file system in memory
//    (debs.mjs) and, as a cpio archive, the first file system of a machine in
//    the emulator. Nothing of it is unpacked on this computer.
// 2. That machine makes an ext4 disk, copies itself there and lets dpkg
//    configure every package, as an installer does; then rootfs/ (our files)
//    is copied over it and setup.sh makes the lab's server of it.
// 3. A second machine starts from the disk with systemd. When everything is up
//    its state is saved: memory, processes and devices. A check restores that.
//
// Needs no Linux, no Docker and no administrator rights.
/* eslint-disable no-console -- a command-line script */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { constants, zstdCompressSync } from 'node:zlib';

import { REPO } from '../shared.mjs';
import { Tree, fetchDebs, readDeb, sha256 } from './debs.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const cache = join(REPO, '.cache', 'linux-vm');
const MB = 1024 * 1024;
const DISK_MB = 384;
/** The machine's memory. The state holds all of it, so a check reads this much. */
export const MEMORY_MB = 256;
/** v86's BIOS files, which its npm package doesn't have: pinned to a commit of its repository. */
const BIOS = {
  commit: '511fc784997b3c6fa48567fa39d630a6e325fe31',
  files: {
    'seabios.bin': 'abbce549d75a0cfe9c2b920002c03a08ffa4de3a9cb76b8cd7704d29700b489b',
    'vgabios.bin': '0294200cc57bea6bcf6e5592394952561598205d726b70173c2d55c503fdaa30',
  },
};
/** 2026-11-06 is a Friday. The machine always wakes up at this minute. */
const CLOCK = '2026-11-06 09:00:00 UTC';
const CMDLINE =
  'console=ttyS0 panic=-1 tsc=reliable mitigations=off random.trust_cpu=on audit=0 apparmor=0 loglevel=3';

/** The start of the small file system's only program: the disk, at the lab's date. */
const START = `#!/usr/bin/bash
export PATH=/usr/sbin:/usr/bin
mount -t devtmpfs dev /dev; mount -t proc proc /proc
date -s '${CLOCK}'
depmod -a
modprobe -a ata_piix sd_mod ext4
mount -o noatime /dev/sda1 /mnt
`;
const LAB_INIT = `exec </dev/null >/dev/ttyS0 2>&1
mount --move /dev /mnt/dev; mount --move /proc /mnt/proc; mount -t sysfs sys /mnt/sys
cp -r /lab-rootfs/. /mnt/ && cp /setup.sh /mnt/setup.sh && chroot /mnt bash /setup.sh || { echo INSTALL-FAILED; sleep 1000; }
rm /mnt/setup.sh
# Empty space as zeros, so that the image compresses.
chroot /mnt dd if=/dev/zero of=/zero bs=1M 2>/dev/null
rm /mnt/zero
chroot /mnt df -h /
chroot /mnt sync
umount /mnt/sys /mnt/dev /mnt/proc
mount -o remount,ro /mnt || { echo INSTALL-FAILED; sleep 1000; }
echo INSTALL-DONE
sleep 1000
`;

/** Files no check needs. Licences (usr/share/doc/<package>/copyright) stay. */
const DROP =
  /^usr\/share\/(man(?!\/man7\/bash-builtins)|locale|info|lintian|bug|doc-base|gtk-doc)(\/|$)/;
const MODULES =
  /\/kernel\/(block|lib|crypto|arch|fs\/(ext4|jbd2|mbcache|autofs|configfs|overlayfs)|net\/(netfilter|ipv4|ipv6|packet|unix)|drivers\/(ata\/(libata|ata_piix|ata_generic)|scsi\/(scsi_mod|scsi_common|sd_mod)|block\/loop|net\/(dummy|veth)|virtio|char\/(virtio_console|hw_random)))/;

const log = (started) => (text) =>
  console.log(`[linux vm ${((Date.now() - started) / 1000).toFixed(0).padStart(4)} s] ${text}`);

const ab = (buf) => {
  const copy = new Uint8Array(buf.length);
  copy.set(buf);
  return copy.buffer;
};

async function biosFiles() {
  const out = {};
  for (const [name, sum] of Object.entries(BIOS.files)) {
    const file = join(cache, name);
    if (!existsSync(file) || sha256(readFileSync(file)) !== sum) {
      const res = await fetch(
        `https://raw.githubusercontent.com/copy/v86/${BIOS.commit}/bios/${name}`,
      );
      if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (sha256(buf) !== sum) throw new Error(`${name}: sha256 ${sha256(buf)}, expected ${sum}`);
      writeFileSync(file, buf);
    }
    out[name] = ab(readFileSync(file));
  }
  return out;
}

/** Every package's files, with dpkg's own records, as if dpkg had unpacked them. */
function unpackAll(packages) {
  const tree = new Tree();
  let kernel = null;
  let status = '';
  for (const p of packages) {
    const { control, files } = readDeb(readFileSync(join(cache, 'debs', `${p.sha256}.deb`)), cache);
    if (p.name.startsWith('linux-image')) {
      for (const f of files) {
        if (f.path.startsWith('boot/vmlinuz')) kernel = f.data;
        if (
          /^(usr\/)?lib\/modules/.test(f.path) &&
          (f.type === 'file'
            ? MODULES.test(f.path) || /modules\.(order|builtin)/.test(f.path)
            : f.type !== 'dir')
        )
          tree.set(f);
      }
      continue;
    }
    const text = control
      .find((c) => c.path === 'control')
      .data.toString()
      .trim();
    const arch = /^Architecture: (.*)$/m.exec(text)[1];
    const name = /^Multi-Arch: same$/m.test(text) ? `${p.name}:${arch}` : p.name;
    status += `${text.replace('\n', '\nStatus: install ok unpacked\n')}\n\n`;
    for (const c of control)
      if (c.type === 'file' && c.path !== 'control')
        tree.set({ ...c, path: `var/lib/dpkg/info/${name}.${c.path}` });
    tree.file(
      `var/lib/dpkg/info/${name}.list`,
      `/.\n${files.map((f) => `/${f.path}`).join('\n')}\n`,
    );
    for (const f of files) {
      if (DROP.test(f.path)) continue;
      if (f.path.startsWith('usr/share/doc/') && f.type !== 'dir' && !f.path.endsWith('/copyright'))
        continue;
      tree.set(f);
    }
  }
  tree.file('var/lib/dpkg/status', status);
  tree.file('var/lib/dpkg/available', '');
  tree.file('var/lib/dpkg/info/format', '1\n');
  return { tree, kernel };
}

/** The small file system the second machine starts from: load the disk's driver, go to the disk. */
function startFs(tree) {
  const small = new Tree();
  const want =
    /^usr\/(bin\/(bash|mount|umount|kmod|date|cp|rm|sleep)|sbin\/(switch_root|modprobe|depmod|chroot))$|\/(ld-linux|lib(c|tinfo|mount|blkid|selinux|pcre2-8|zstd|lzma|crypto|uuid|acl|attr|gmp))[.-][^/]*$|^lib\/modules|^usr\/lib\/modules.*\/(crc16|mbcache|jbd2|crc32c_generic|libcrc32c|ext4|libata|ata_piix|scsi_mod|scsi_common|sd_mod|t10-pi|crc64[^/]*|crct10dif[^/]*|crc-t10dif)\.ko$/;
  for (const e of tree.entries.values()) if (e.type !== 'dir' && want.test(e.path)) small.set(e);
  return small;
}

/** Adds a folder of this repository to a tree; files in …/bin and …/sbin, and *.sh, are programs. */
function addFolder(tree, dir, base = '') {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const path = base ? `${base}/${name}` : name;
    if (statSync(full).isDirectory()) addFolder(tree, full, path);
    else
      tree.file(
        path,
        readFileSync(full, 'utf8').replace(/\r\n/g, '\n'),
        /(^|\/)s?bin\//.test(path) ? 0o755 : 0o644,
      );
  }
}

/** Follows the machine's serial line until `done` matches; its lines go to the log. */
function watch(machine, say, { done, failed, minutes }) {
  return new Promise((resolve, reject) => {
    const last = [];
    let line = '';
    const timer = setTimeout(
      () =>
        reject(
          new Error(
            `The machine was not ready in ${minutes} minutes:\n${last.join('\n')}\n${line}`,
          ),
        ),
      minutes * 60_000,
    );
    machine.emulator.add_listener('serial0-output-byte', (b) => {
      if (b === 13) return;
      if (b !== 10) {
        line += String.fromCharCode(b);
        return;
      }
      last.push(line);
      if (last.length > 60) last.shift();
      say(line);
      if (done.test(line)) {
        clearTimeout(timer);
        resolve();
      } else if (failed.test(line)) {
        clearTimeout(timer);
        reject(new Error(`The machine could not be built:\n${last.join('\n')}`));
      }
      line = '';
    });
  });
}

/** Builds (or takes from .cache) the machine; returns { dir } with its files and their description. */
export async function buildMachine({ v86, fresh = false, verbose = false }) {
  const say = log(Date.now());
  const loud = verbose ? say : () => undefined;
  mkdirSync(cache, { recursive: true });
  const { connect, startMachine } = await import(
    pathToFileURL(join(REPO, 'plugins', 'linux', 'harness', 'vm.mjs')).href
  );
  const bios = await biosFiles();
  const lock = JSON.parse(readFileSync(join(here, 'packages.json'), 'utf8'));
  const engine = {
    v86: join(v86, 'build', 'libv86.mjs'),
    wasm: join(v86, 'build', 'v86.wasm'),
    bios: { buffer: bios['seabios.bin'] },
    vga_bios: { buffer: bios['vgabios.bin'] },
  };

  // 1. The packages.
  await fetchDebs(lock, join(cache, 'debs'));
  const key1 = sha256(
    JSON.stringify(lock) + String(MODULES) + String(DROP) + readFileSync(join(here, 'debs.mjs')),
  ).slice(0, 16);
  const base = join(cache, `base-${key1}.cpio`);
  const small = join(cache, `start-${sha256(key1 + String(startFs)).slice(0, 16)}.cpio`);
  const kernelFile = join(cache, `vmlinuz-${key1}`);
  if (!existsSync(kernelFile) || !existsSync(small) || fresh) {
    say('reading the packages');
    const { tree, kernel } = unpackAll(lock.packages);
    writeFileSync(base, tree.cpio());
    writeFileSync(small, startFs(tree).cpio());
    writeFileSync(kernelFile, kernel);
  }
  const kernel = ab(readFileSync(kernelFile));

  // 2. The disk: first Debian, then the lab's own files and settings on it.
  const text = (name) => readFileSync(join(here, name), 'utf8').replace(/\r\n/g, '\n');
  const key2 = sha256(key1 + DISK_MB + text('install.sh')).slice(0, 16);
  const debianFile = join(cache, `debian-${key2}.img`);
  const diskRun = async (disk, minutes, memory, initrd) => {
    const machine = await startMachine({
      ...engine,
      memory_size: memory * MB,
      bzimage: { buffer: kernel },
      initrd: { buffer: ab(initrd) },
      cmdline: `${CMDLINE} rdinit=/init`,
      hda: { buffer: disk.buffer },
    });
    const done = watch(machine, loud, {
      done: /^INSTALL-DONE/,
      failed: /^INSTALL-FAILED|Kernel panic/,
      minutes,
    });
    machine.emulator.run();
    await done;
    await machine.emulator.stop();
    await machine.emulator.destroy();
  };
  if (!existsSync(debianFile) || fresh) {
    for (const f of readdirSync(cache)) if (/^debian-/.test(f)) rmSync(join(cache, f));
    say('installing Debian on a disk image (5 to 20 minutes)');
    const disk = new Uint8Array(DISK_MB * MB);
    const view = new DataView(disk.buffer);
    // One Linux partition, from the first MiB to the end.
    disk.set([0x80, 0, 0, 0, 0x83], 446);
    view.setUint32(446 + 8, 2048, true);
    view.setUint32(446 + 12, (DISK_MB * MB) / 512 - 2048, true);
    disk.set([0x55, 0xaa], 510);
    const init = new Tree();
    init.file('init', text('install.sh'), 0o755);
    await diskRun(disk, 60, 768, Buffer.concat([readFileSync(base), init.cpio()]));
    writeFileSync(debianFile, disk);
  }
  const ours = new Tree();
  addFolder(ours, join(here, 'rootfs'), 'lab-rootfs');
  ours.file('init', START + LAB_INIT, 0o755);
  ours.file('setup.sh', text('setup.sh'), 0o755);
  const oursCpio = ours.cpio();
  const key3 = createHash('sha256')
    .update(key2 + String(startFs))
    .update(oursCpio)
    .digest('hex')
    .slice(0, 16);
  const diskFile = join(cache, `disk-${key3}.img`);
  if (!existsSync(diskFile) || fresh) {
    for (const f of readdirSync(cache)) if (/^disk-/.test(f)) rmSync(join(cache, f));
    say('making the lab’s server of it');
    const disk = new Uint8Array(ab(readFileSync(debianFile)));
    await diskRun(disk, 30, 256, Buffer.concat([readFileSync(small), oursCpio]));
    writeFileSync(diskFile, disk);
  }

  // 3. The running machine.
  say('starting it');
  const start = new Tree();
  start.file(
    'init',
    `${START}mount --move /dev /mnt/dev; mount --move /proc /mnt/proc\nexec switch_root /mnt /sbin/init\n`,
    0o755,
  );
  const machine = await startMachine({
    ...engine,
    memory_size: MEMORY_MB * MB,
    bzimage: { buffer: kernel },
    initrd: { buffer: ab(Buffer.concat([readFileSync(small), start.cpio()])) },
    cmdline: `${CMDLINE} rdinit=/init`,
    hda: { url: diskFile, async: true, size: DISK_MB * MB },
  });
  const ready = watch(machine, loud, {
    done: /^MACHINE-READY/,
    failed: /Kernel panic|^MACHINE-FAILED/,
    minutes: 20,
  });
  machine.emulator.run();
  await ready;
  // The agent answers, and waits again: freeze.
  const said = await connect(machine).exec('sync; echo ready');
  if (said.out !== 'ready\n')
    throw new Error(`The machine’s agent doesn’t work: ${JSON.stringify(said)}`);
  const now = machine.now();
  const state = new Uint8Array(await machine.emulator.save_state());
  await machine.emulator.destroy();
  say(`its state is ${(state.length / 1e6).toFixed(0)} MB`);
  return { state, now, diskFile, bios };
}

/** Writes the machine into a pack's folder, as the harness (vm.mjs, openMachine) reads it. */
export function writeMachine({ state, now, diskFile, bios }, dir) {
  mkdirSync(dir, { recursive: true });
  const lock = JSON.parse(readFileSync(join(here, 'packages.json'), 'utf8'));
  writeFileSync(
    join(dir, 'state.zst'),
    zstdCompressSync(state, { params: { [constants.ZSTD_c_compressionLevel]: 12 } }),
  );
  copyFileSync(diskFile, join(dir, 'disk.img'));
  for (const [name, data] of Object.entries(bios))
    writeFileSync(join(dir, name), new Uint8Array(data));
  writeFileSync(
    join(dir, 'machine.json'),
    JSON.stringify({ memory: MEMORY_MB * MB, disk: DISK_MB * MB, now, clock: CLOCK }, null, 2),
  );
  writeFileSync(
    join(dir, 'LICENSES.txt'),
    [
      'The machine in this folder is made of free software, unchanged:',
      '',
      `- Debian 12 "bookworm" packages from ${lock.snapshot}.`,
      '  Each one’s licence is inside the disk image, in /usr/share/doc/<package>/copyright, and its',
      '  source code is at https://snapshot.debian.org/package/<source package>/<version>/.',
      '- SeaBIOS and its VGA BIOS (LGPL 3), as built by the v86 project (https://github.com/copy/v86).',
      '',
      ...lock.packages.map((p) => `${p.name} ${p.version}`),
      '',
    ].join('\n'),
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [v86, out] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  writeMachine(
    await buildMachine({ v86, fresh: process.argv.includes('--fresh'), verbose: true }),
    out,
  );
  console.log('MACHINE WRITTEN');
  process.exit(0);
}
