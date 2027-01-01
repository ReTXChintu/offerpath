#!/bin/bash
# The first machine's only program (build-vm.mjs, step 2): it makes the disk,
# copies the packages there and lets dpkg configure them.
export PATH=/usr/sbin:/usr/bin HOME=/root LC_ALL=C.UTF-8
mount -t proc proc /proc
mount -t sysfs sys /sys
mount -t devtmpfs dev /dev
exec </dev/null >/dev/ttyS0 2>&1

fail() {
  echo "INSTALL-FAILED: $*"
  sleep 1000
}
step() { echo "== $(cut -d' ' -f1 /proc/uptime) $*"; }

date -s '2026-10-01 08:00:00 UTC' >/dev/null
step 'the disk'
depmod -a
modprobe -a ata_piix sd_mod ext4 || fail 'the disk driver'
# No journal: the disk is thrown away after every check.
mkfs.ext4 -q -L root -O ^has_journal -m 1 /dev/sda1 || fail mkfs
mount /dev/sda1 /mnt || fail mount
step 'copying'
tar -C / --exclude=./proc --exclude=./sys --exclude=./dev --exclude=./mnt --exclude=./init \
  --one-file-system -cf - . | tar -C /mnt -xf - || fail copy
mkdir -p /mnt/{proc,sys,dev,mnt,run}
mount --move /proc /mnt/proc
mount --move /sys /mnt/sys
mount --move /dev /mnt/dev

cat >/mnt/configure.sh <<'END'
#!/bin/bash
export DEBIAN_FRONTEND=noninteractive DEBCONF_NONINTERACTIVE_SEEN=true
printf '#!/bin/sh\nexit 101\n' >/usr/sbin/policy-rc.d
chmod 755 /usr/sbin/policy-rc.d
ldconfig
# The lab's SSH servers use an ed25519 key only: making the RSA one takes minutes here.
touch /etc/ssh/ssh_host_{rsa,ecdsa}_key
/var/lib/dpkg/info/base-passwd.preinst install || exit 1
dpkg --configure --force-depends base-passwd || exit 1
dpkg --configure -a --force-depends 2>&1 | grep -v '^Setting up' 
dpkg-query -W -f '${db:Status-Status} ${Package}\n' | grep -v '^installed' && exit 1
rm /usr/sbin/policy-rc.d /etc/ssh/ssh_host_{rsa,ecdsa}_key
END
step 'configuring the packages'
chroot /mnt bash /configure.sh || fail 'dpkg --configure'
rm /mnt/configure.sh
step 'saving'
df -h /mnt
umount /mnt/{proc,sys,dev} 2>/dev/null
sync
mount -o remount,ro /mnt
step 'done'
echo INSTALL-DONE
sleep 1000
