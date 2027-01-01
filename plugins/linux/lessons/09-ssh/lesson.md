---
id: ssh
title: SSH keys, its config file and rsync
order: 9
minutes: 22
interviewWeight: 2
topics: [linux, ssh, ssh keys, authorized_keys, ssh config, rsync]
---

## step let-a-key-in
title: Let a key in
kind: code
lang: shell
check: script
minutes: 8

### concept
With SSH **keys** there is no password to guess or steal. A key is a pair:

- the **private** key stays with the one who logs in, `~/.ssh/id_ed25519`. Never send it, never commit it;
- the **public** key (`.pub`) goes to the server, as one line in `~/.ssh/authorized_keys` of the user you log in **as**.

`ssh-keygen -t ed25519 -C "ci pipeline"` makes a pair; `ssh-copy-id user@host` adds your public key when you already can log in another way.

The server refuses keys if others could change them. So:

| Path | Mode |
|---|---|
| `~/.ssh` | `700` |
| `~/.ssh/authorized_keys` | `600` |
| a private key | `600`, or ssh says "UNPROTECTED PRIVATE KEY FILE" |

All of it must belong to that user. Otherwise you get only `Permission denied (publickey)`. The reason is in the **server's** log: `sudo journalctl -u ssh -n 20`. On the client, `ssh -v` shows which keys were tried.

At the first connection, ssh shows the server's fingerprint and asks. It is then kept in `~/.ssh/known_hosts`. If it changes later you get a loud warning: the server was rebuilt, or someone is in between. In this lab, both servers are known already.

Servers should have `PasswordAuthentication no` and `PermitRootLogin no`.

### interview
The private key stays with the client, and the public key goes into authorized_keys of the user on the server. If a key is refused, I check the owner and the modes first, 700 for .ssh and 600 for the file, because sshd ignores them if others can write there, and I read the server's log, since the client only says permission denied. For a pipeline I use its own key for its own user with few rights.

### task
The pipeline must log in to this server as the user `deploy`. Its key pair is in your home folder: `~/ci_key` (private, so that you can test) and `~/ci_key.pub`.

Make this work: `ssh -i ~/ci_key deploy@localhost whoami`. The old key of a colleague that is already there must keep working.

### hints
1. Add the public key to the file of the user deploy. Another key is in it already, so append.
2. Still "Permission denied"? Look at the owner and mode of deploy's .ssh folder and the file in it, and at the server's log.
3. You write as root, so check that the files still belong to deploy afterwards.

## step ssh-config
title: Short names for your servers
kind: code
lang: shell
check: script
minutes: 6

### concept
Nobody types `ssh -i ~/.ssh/backup_key -p 2222 deploy@10.0.0.30` each time. `~/.ssh/config` gives it a name:

```
Host staging
    HostName 203.0.113.20
    User deploy
    Port 2222
    IdentityFile ~/.ssh/staging_key
    IdentitiesOnly yes

Host *
    ServerAliveInterval 30
```

Then `ssh staging` is enough, and `scp`, `rsync` and `git` know the name too.

- For each setting the **first** value that fits wins, so special hosts come first and `Host *` last.
- `IdentitiesOnly yes`: offer only this key. Without it, ssh tries all keys of your agent, and the server may hang up with "Too many authentication failures".
- `ProxyJump bastion` goes through another server: the private machines have no public address, and you reach them through one guarded door. On the command line: `ssh -J bastion db-1`.
- `ControlMaster auto` with a `ControlPath` and `ControlPersist 60` keeps one connection open and uses it again, so the next `ssh` or `rsync` to the same server starts at once. That helps in deploy scripts.
- **Tunnels**: `ssh -L 5433:db-1:5432 staging` makes the remote database reachable at `localhost:5433` on your computer.

### interview
I keep hosts in ~/.ssh/config with their user, key and port, so ssh, scp, rsync and git all use the same short name. Private servers I reach with ProxyJump over a bastion. For a database that isn't public I open a local tunnel with ssh -L instead of opening its port to the internet.

### task
The editor is the file `~/.ssh/config`. Make `ssh backup` log in to the server `backup-1.internal` as the user `deploy`, with the key `~/.ssh/backup_key` and **no other** key.

A second server will use the same user: `ssh files` must go to `files.internal`, with the same user and key.

### hints
1. One block per name, or one block for both with their common settings. The real address, the user and the key each have their own word.
2. One more setting tells ssh to offer only the key that you named.

## step mirror-a-folder
title: Mirror a folder with rsync
kind: code
lang: shell
check: script
minutes: 8

### concept
`rsync` copies folders, here or over SSH, and sends only what has **changed**. Run it a second time and it has nothing to do.

```bash
rsync -av --delete --exclude node_modules/ --dry-run site/ backup:/srv/backups/site/
```

- `-a` (archive): with subfolders, times, modes and links. `-v` lists files, `-z` compresses on the way.
- `--delete` removes files on the other side that are gone here. Without it, old files stay for ever.
- `--dry-run` (`-n`) only shows what would happen. **Always** use it first together with `--delete`.
- `--exclude PATTERN` leaves files out. Excluded files are also safe from `--delete`.

And the famous **slash at the end of the source**:

| Command | Result |
|---|---|
| `rsync -a site/ host:/backup/` | the **content** of site is in `/backup/` |
| `rsync -a site host:/backup/` | the folder itself: `/backup/site/` |

A wrong slash together with `--delete` can empty the wrong folder.

A mirror is not yet a **backup**: an error is mirrored too. For that you need older versions (`--link-dest` makes cheap daily copies) and a test that you can restore.

### interview
rsync only transfers the differences, so I use it for deploys and for backups over SSH. A slash at the end of the source means the content of the folder, without it the folder itself. With --delete it becomes a true mirror, and then I do a dry run first. A mirror alone isn't a backup, because mistakes are copied as well, so I keep dated versions.

### task
Mirror `~/site` to `/srv/backups/site` on the server `backup` (the name works already: try `ssh backup ls -l /srv/backups/site`).

1. Afterwards `/srv/backups/site/index.html` is the same as yours. There must be no `/srv/backups/site/site`.
2. A page that you deleted here is deleted there too.
3. `node_modules` and the file `.env` are **not** sent.
4. The file `uploads.keep` on the other side is only there. It must **survive**.

### hints
1. Look at both sides first, and use the dry run until the list is what you want.
2. Three files or folders must be left alone. The same option does it for all of them.
3. Think about the slash at the end of your own folder.
