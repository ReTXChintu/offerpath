// The Git plugin's dependency pack build step, run by scripts/playgrounds/build-packs.mjs
// inside the pack folder after `npm ci`, with the pinned Node.
//
// `npm ci` has already run dugite's install script, which downloads the portable
// Git that dugite-native builds for this OS and CPU (checked against the sha256
// in dugite's own script/embedded-git.json) into node_modules/dugite/git/. This
// step:
//   1. removes the parts of that Git the lessons never use (Git Credential
//      Manager and its UI libraries, Git LFS, scalar, the HTTP transports): the
//      playground only talks to repositories inside its own work folder;
//   2. proves the trimmed Git still works (init, commit, branch, merge, rebase,
//      a local clone and push) and fails the build if it doesn't;
//   3. writes pack-data/GIT-NOTICE.txt: Git is GPL-2.0, shipped as built by
//      dugite-native (unmodified binaries, some optional programs left out),
//      with where its source is.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const dugite = path.join(process.cwd(), 'node_modules', 'dugite');
const gitDir = path.join(dugite, 'git');
if (!fs.existsSync(gitDir)) {
  throw new Error(
    'node_modules/dugite/git is missing: dugite’s install script did not download Git (were install scripts disabled?).',
  );
}

/** Files of the embedded Git that the playground never runs. */
const UNUSED = [
  /^git-credential-manager/i,
  /^gcmcore\.dll$/i,
  /^avalonia/i,
  /skiasharp/i,
  /harfbuzzsharp/i,
  /^av_libglesv2\.dll$/i,
  /^msalruntime\.dll$/i,
  /^microsoft\..*\.dll$/i,
  /^system\..*\.dll$/i,
  /^microcom\.runtime\.dll$/i,
  /^(github|gitlab|atlassian\.bitbucket)\.dll$/i,
  /^git-lfs(\.exe)?$/i,
  /^scalar(\.exe)?$/i,
  /^git-remote-https?(\.exe)?$/i,
  /^git-remote-ftps?(\.exe)?$/i,
  /^git-http-(fetch|push)(\.exe)?$/i,
  /^docx(2txt|-strip-pii)(\.exe)?$/i,
];

let removed = 0;
let removedBytes = 0;
function trim(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) trim(full);
    else if (UNUSED.some((re) => re.test(entry.name))) {
      removedBytes += entry.isFile() ? fs.statSync(full).size : 0;
      fs.rmSync(full, { force: true });
      removed++;
    }
  }
}
trim(gitDir);
console.log(`[git pack] removed ${removed} unused files (${(removedBytes / 1e6).toFixed(1)} MB)`);

// The trimmed Git must still do everything the lessons do.
const { setupEnvironment } = await import('dugite');
const home = fs.mkdtempSync(path.join(process.cwd(), 'git-smoke-'));
const { env, gitLocation } = setupEnvironment({
  HOME: home,
  USERPROFILE: home,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: path.join(home, '.gitconfig'),
  GIT_AUTHOR_NAME: 'Pack Build',
  GIT_AUTHOR_EMAIL: 'build@example.com',
  GIT_COMMITTER_NAME: 'Pack Build',
  GIT_COMMITTER_EMAIL: 'build@example.com',
  GIT_EDITOR: ':',
  GIT_TERMINAL_PROMPT: '0',
  GIT_ALLOW_PROTOCOL: 'file',
});
const git = (cwd, ...args) =>
  execFileSync(gitLocation, args, { cwd, env, encoding: 'utf8', windowsHide: true });
const repo = path.join(home, 'repo');
fs.mkdirSync(repo);
git(repo, 'init', '-q', '-b', 'main');
fs.writeFileSync(path.join(repo, 'a.txt'), 'one\n');
git(repo, 'add', 'a.txt');
git(repo, 'commit', '-q', '-m', 'First');
git(repo, 'switch', '-q', '-c', 'feature');
fs.writeFileSync(path.join(repo, 'b.txt'), 'two\n');
git(repo, 'add', '.');
git(repo, 'commit', '-q', '-m', 'Second');
git(repo, 'switch', '-q', 'main');
fs.writeFileSync(path.join(repo, 'c.txt'), 'three\n');
git(repo, 'add', '.');
git(repo, 'commit', '-q', '-m', 'Third');
git(repo, 'rebase', '-q', 'feature');
git(repo, 'merge', '-q', '--no-ff', 'feature');
git(home, 'init', '-q', '-b', 'main', '--bare', 'origin.git');
git(repo, 'remote', 'add', 'origin', '../origin.git');
git(repo, 'push', '-q', 'origin', 'main');
git(home, 'clone', '-q', 'origin.git', 'copy');
const count = git(path.join(home, 'copy'), 'rev-list', '--count', 'HEAD').trim();
if (count !== '3') throw new Error(`[git pack] smoke test: expected 3 commits in the clone, got ${count}`);
const version = git(repo, '--version').trim();
fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
console.log(`[git pack] ${version} works after trimming`);

const embedded = JSON.parse(
  fs.readFileSync(path.join(dugite, 'script', 'embedded-git.json'), 'utf8'),
);
const build = embedded[`${process.platform}-${process.arch}`];
const { version: dugiteVersion } = JSON.parse(
  fs.readFileSync(path.join(dugite, 'package.json'), 'utf8'),
);
fs.mkdirSync('pack-data', { recursive: true });
fs.writeFileSync(
  path.join('pack-data', 'GIT-NOTICE.txt'),
  `This pack contains ${version}, the portable build of dugite-native
(https://github.com/desktop/dugite-native), downloaded by dugite ${dugiteVersion} (MIT)
from ${build?.url ?? 'its release for this platform'}
and checked against sha256 ${build?.checksum ?? '(see dugite/script/embedded-git.json)'}.

Git is free software under the GNU General Public License, version 2
(node_modules/dugite/git/LICENSE.txt and COPYING where the build has it). The
binaries are shipped unmodified. These optional programs were left out because
the playground never runs them: Git Credential Manager and its libraries, Git
LFS, scalar, and the HTTP transports.

Source code: Git at https://github.com/git/git (the tag of the version above),
Git for Windows at https://github.com/git-for-windows/git, and the scripts that
build this distribution at https://github.com/desktop/dugite-native (the release
named in the URL above).
`,
);
