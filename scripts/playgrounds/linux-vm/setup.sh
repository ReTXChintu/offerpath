#!/bin/bash
# Makes the lab's server of a fresh Debian (runs inside it, build-vm.mjs step 2).
set -e
echo web-1 >/etc/hostname
printf '127.0.0.1\tlocalhost\n127.0.1.1\tweb-1\n' >/etc/hosts
echo '/dev/sda1 / ext4 noatime,errors=remount-ro 0 1' >/etc/fstab
useradd -m -s /bin/bash -G sudo,adm dev
echo 'dev ALL=(ALL) NOPASSWD: ALL' >/etc/sudoers.d/dev
chmod 440 /etc/sudoers.d/dev
systemctl enable lab-agent.service
systemctl mask getty@tty1.service serial-getty@ttyS0.service systemd-timesyncd.service e2scrub_reap.service
systemctl disable e2scrub_all.timer fstrim.timer dpkg-db-backup.timer logrotate.timer || true
