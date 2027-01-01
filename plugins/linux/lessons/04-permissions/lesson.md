---
id: permissions
title: Permissions, ownership and sudo
order: 4
minutes: 24
interviewWeight: 3
topics: [linux, permissions, chmod, chown, umask, setgid, sudo, sudoers]
---

## step who-may-read
title: "Permission denied"
kind: code
lang: shell
check: script
minutes: 8

### concept
Every file has an **owner**, a **group** and three sets of rights, for the owner (u), the group (g) and everyone else (o):

```
-rw-r----- 1 root shop 84 Nov  6 08:12 env
 uuugggooo   owner group
```

| Right | On a file | On a folder |
|---|---|---|
| `r` = 4 | read it | list the names in it |
| `w` = 2 | change it | create, rename and **delete** files in it |
| `x` = 1 | run it | go into it, reach the files inside |

Add the numbers per set: `640` is rw- r-- ---. Only the **first** set that fits counts: if you are the owner, the group's rights don't matter.

Two surprises: to delete a file you need `w` on the **folder**, not on the file. And to read `/a/b/c` you need `x` on `/`, `a` and `b` too. `namei -l /a/b/c` shows all of them.

- `chmod 640 f`, `chmod u+x f`, `chmod -R g+rX dir` (capital X: only folders and programs).
- `chown root:shop f` sets owner and group; only root may do it.
- `id shop` shows a user's groups.

Never fix it with `chmod 777`: that lets every process on the machine change the file.

### interview
I find out which user the process runs as, then check the file's owner, group and mode, and the x bit on every folder above it. A secret should be owned by root, with the service's group and mode 640: the service can read it but not change it, and nobody else can see it. I don't use 777, because that hides the problem and lets any user change the file.

### task
The service `shop-api` runs as the user `shop` and must read `/etc/shop-api/secrets.env`, but it gets "Permission denied". Fix it with the fewest rights that work:

1. the user `shop` can **read** the file, but **not change** it;
2. `root` stays the owner and can read and write it;
3. no other user can read it. Check this yourself with `sudo -u nobody cat …`.

### hints
1. Look at owner, group and mode, and at the folder as well. Which groups is the user shop in?
2. Give the file to a group that the service is in. Then the three sets are: root, the service, everyone else.

## step team-folder
title: A folder for a whole team
kind: code
lang: shell
check: script
minutes: 8

### concept
Where do the rights of a **new** file come from? A program asks for 666 (a file) or 777 (a folder), and the process's **umask** takes rights away. With the usual umask `022`, files get 644 and folders 755: the group can't write. With `027`, others get nothing; with `002`, the group may write.

A new file belongs to the user who makes it, and to that user's **main group**. That is a problem in a shared folder: Alice's files have the group `alice`, and Bob can't edit them.

The **setgid** bit on a folder solves it: new files inside take the **folder's** group, and new folders inherit the bit. `chmod 2770 dir` or `chmod g+s dir`; `ls -ld` shows an `s`: `drwxrws---`.

The other special bits:

- **setuid** on a program: it runs as the file's **owner**. `passwd` needs it to change `/etc/shadow`. It is a risk: `find / -perm -4000` lists them in a security review.
- **Sticky** on a folder (`1777`, a `t`): only the owner may delete a file, although everyone can write there. That is `/tmp`.

Groups: `groupadd reports`, `usermod -aG reports alice`. Without `-a` you **replace** all of Alice's other groups. New groups count from the next login.

### interview
For a shared folder I make a group, give the folder that group, and set the setgid bit, so that new files inherit the group instead of the creator's own. The umask decides whether the group can write to them. I add people with usermod -aG, and never forget the a, because without it the user loses the other groups.

### task
Alice and Bob (users `alice` and `bob`) write reports together. Make the folder `/srv/reports` for them:

1. a group `reports` with both of them in it, and they keep their other groups;
2. both can create files in the folder, and **every new file there gets the group `reports`** by itself;
3. everyone else can't even list the folder.

### hints
1. Make the group first, then add the users without taking their other groups away, then the folder with its group.
2. One special bit on the folder passes its group on to new files. In the four-digit form it is the first digit.

## step one-command
title: Let deploy restart one service, and nothing else
kind: code
lang: shell
check: script
minutes: 8

### concept
`sudo` runs a command as another user, root by default, if the rules allow it. It logs who did what, and nobody needs root's password. The rules are in `/etc/sudoers` and in files in `/etc/sudoers.d/`:

```
alice   ALL=(ALL:ALL) ALL
backup  ALL=(root) NOPASSWD: /usr/bin/rsync
```

Read it as: **who**, on which **host** = (as **whom**) options: which **commands**. A pipeline can't type a password, so automation needs `NOPASSWD`, and that is fine when the command is narrow. The command needs its full path. Arguments in the rule must match exactly, and a rule without arguments allows **any**.

- A mistake in these files can lock everyone out of sudo. Use `visudo`, which checks before it saves, or write the file and test it: `visudo -cf file`.
- Files there should have mode `440` and no dot in their name (files with a dot are skipped).
- `sudo -l` lists what you may do; `sudo -u deploy …` runs as somebody else; `sudo -i` opens a root shell.

Redirects are done by **your** shell, before sudo: `sudo echo x > /etc/file` fails. Use `echo x | sudo tee /etc/file`.

Beware of rules that are bigger than they look: `vim`, `less`, `find` or `tar` under sudo can open a root shell.

### interview
I give a deploy user a sudoers rule for exactly one command with its full path and arguments, with NOPASSWD because no person is there. I check the file with visudo -c before it goes live. I avoid rules for editors or pagers, since those can start a shell and the user would effectively be root.

### task
The pipeline logs in as `deploy` and must restart the app. Write the file `/etc/sudoers.d/deploy` so that `deploy` can run

```
sudo systemctl restart shop-api
```

**without a password**, and may run **nothing else** with sudo. The program is `/usr/bin/systemctl`. The file must be valid and have the mode `440`.

You can try it as that user: `sudo -u deploy sudo -n systemctl restart shop-api`.

### hints
1. Your own shell does the redirect, and it isn't root. Let a program that runs with sudo write the file.
2. The rule names the user, all hosts, root, the option for "no password" and the full command with its arguments.
3. Check the file with the tool that reads sudo rules, then try one allowed and one forbidden command.
