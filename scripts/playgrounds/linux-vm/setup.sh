#!/bin/bash
# Makes the lab's server of a fresh Debian (runs inside it, build-vm.mjs step 2).
set -e
chmod 755 /
echo web-1 >/etc/hostname
printf '127.0.0.1\tlocalhost\n127.0.1.1\tweb-1\n' >/etc/hosts
printf 'nameserver 10.0.0.2\nsearch internal\noptions timeout:2 attempts:2\n' >/etc/resolv.conf
echo '/dev/sda1 / ext4 noatime,errors=remount-ro 0 1' >/etc/fstab
chmod 755 /usr/local/lib/lab/{db-server,backup-server}

# dev is you. deploy and shop are the accounts a server has for its software.
cp /usr/local/lib/lab/bashrc /etc/skel/.bashrc
cp /usr/local/lib/lab/profile /etc/skel/.profile
useradd -m -s /bin/bash -G sudo,adm,systemd-journal dev
useradd -m -s /bin/bash deploy
useradd -r -s /usr/sbin/nologin -d /nonexistent shop
echo 'dev ALL=(ALL) NOPASSWD: ALL' >/etc/sudoers.d/dev
chmod 440 /etc/sudoers.d/dev
# No password: a locked account can't even log in with a key, so "*", not "!".
usermod -p '*' deploy
usermod -p '*' dev

# One host key for both servers, of the kind that is quickest in the emulator. They know each
# other already: a first connection would stop to ask.
rm -f /etc/ssh/ssh_host_*
ssh-keygen -q -t ecdsa -N '' -C root@web-1 -f /etc/ssh/ssh_host_ecdsa_key
echo "localhost,127.0.0.1,web-1,web-1.internal,10.0.0.10,backup-1,backup-1.internal,files.internal,10.0.0.30 $(cut -d' ' -f1,2 /etc/ssh/ssh_host_ecdsa_key.pub)" \
  >/etc/ssh/ssh_known_hosts
echo 'LANG=C.UTF-8' >/etc/default/locale

# The app, in releases with a link to the current one.
ln -s releases/2026-10-28 /srv/shop/current
chown -R deploy:deploy /srv/shop
chmod 755 /srv/shop/releases/*/bin/*
install -d -o shop -g shop -m 750 /var/lib/shop-api
chgrp shop /etc/shop-api/env
chmod 640 /etc/shop-api/env

rm -f /etc/nginx/sites-enabled/default /var/www/html/index.nginx-debian.html
ln -s ../sites-available/shop /etc/nginx/sites-enabled/shop
sed -i 's/^worker_processes auto;/worker_processes 1;/' /etc/nginx/nginx.conf

sed -i 's/^#\?RuntimeMaxUse=.*/RuntimeMaxUse=16M/' /etc/systemd/journald.conf
systemctl enable lab-network.service lab-agent.service shop-api.service
systemctl mask getty@tty1.service serial-getty@ttyS0.service serial-getty@hvc0.service systemd-logind.service systemd-timesyncd.service e2scrub_reap.service
for unit in e2scrub_all.timer fstrim.timer dpkg-db-backup.timer logrotate.timer; do
  systemctl disable "$unit" || true
done
# Units and generators for hardware and set-ups this machine doesn't have. systemd
# reads them all at every daemon-reload, which costs seconds in the emulator.
mkdir -p /etc/systemd/system-generators
for generator in /usr/lib/systemd/system-generators/*; do
  ln -s /dev/null "/etc/systemd/system-generators/${generator##*/}"
done
cd /usr/lib/systemd/system
for pattern in '*udev*' '*initrd*' '*cryptsetup*' '*integritysetup*' '*veritysetup*' '*pcrphase*' '*firstboot*' \
  '*repart*' '*sysext*' '*pstore*' '*hibernat*' '*suspend*' '*sleep*' '*homed*' '*networkd*' '*resolved*' '*timesyncd*' \
  '*logind*' '*binfmt*' '*hugepages*' '*mqueue*' 'sys-fs-fuse*' 'sys-kernel-*' 'modprobe@*' 'systemd-fsck*' '*initctl*' \
  '*vconsole*' '*machine-id*' '*boot-check*' '*ask-password*' 'kmod-static*' '*update-done*' 'systemd-random-seed*' \
  '*quota*' '*container-getty*' '*debug-shell*' '*oomd*' '*userdb*' '*growfs*' 'e2scrub*' '*plymouth*' '*userwork*' \
  '*journald-audit*' '*modules-load*' 'systemd-hwdb*' '*portabled*' '*network-generator*' '*network-wait*'; do
  find . -name "$pattern" -prune -exec rm -r {} +
done
find /etc/systemd/system -xtype l ! -lname /dev/null -delete
cd /

rm -rf /var/log/{dpkg.log,alternatives.log,bootstrap.log} /var/cache/debconf/*-old
