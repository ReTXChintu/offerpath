---
id: fs
title: Files with fs/promises
order: 4
minutes: 11
interviewWeight: 2
topics: [node, node.js, fs, fs/promises, files]
---

## step folder-report
title: Walking a folder without blocking
kind: code
lang: javascript
check: script
minutes: 6

### concept
Node's `fs` module has three styles:

| Style | Example | Use it |
|---|---|---|
| Sync | `readFileSync`, `statSync` | only at startup or in small scripts: it **blocks** the event loop |
| Callback | `readFile(path, cb)` | older code |
| Promise | `import { readFile } from 'node:fs/promises'` | new code, with `await` |

In a server, a sync call stops **every** request while the disk works. Use `fs/promises`.

Useful pieces:

- `readdir(dir, { withFileTypes: true })` gives `Dirent` objects with `isFile()` and `isDirectory()`, so you don't need a `stat` per entry to know what it is;
- `stat(path)` gives `size`, `mtime` and more;
- `path.join` and `path.extname` build and read paths safely on every OS;
- run independent calls **in parallel** with `Promise.all`, instead of one `await` after another in a loop.

**Errors have a `code`.** `ENOENT` = no such file, `EACCES` = no permission, `ENOTDIR` = not a folder, `EEXIST` = already exists. Handle the codes you expect, and **rethrow everything else**.

### interview
In server code I use fs/promises, never the sync functions, because a sync call blocks the event loop for every request. I read folders with readdir and withFileTypes, run independent stats in parallel with Promise.all, and handle errors by their code, like ENOENT for a missing file, rethrowing anything I don't expect.

### task
Write `folderReport(dir)`. It looks at every file in `dir` **and its subfolders** and resolves with:

```js
{ files: 4, bytes: 1234, byExt: { '.json': 2, '.csv': 1, '': 1 } }
```

- `bytes` is the total size of all files; `byExt` counts files per extension (`''` for no extension);
- if `dir` does not exist (`ENOENT`), resolve with `{ files: 0, bytes: 0, byExt: {} }`;
- any other error (for example `dir` is a file: `ENOTDIR`) must reject;
- use `fs/promises` only: no sync calls.

### hints
1. Write a small recursive helper that reads one folder with file types and, for each entry, either goes into the subfolder or records the file's size from a stat call.
2. Catch the error of the top-level read: when its code is ENOENT return the empty report, otherwise throw it again.

## step atomic-write
title: Safe writes: temp file, then rename
kind: code
lang: javascript
check: script
minutes: 5

### concept
`writeFile('data.json', text)` is not atomic. If the process crashes or the disk fills up halfway, `data.json` is left **half written**, and the next start fails to parse it. The old good data is gone too.

The safe pattern, used by databases and package managers:

1. write the new content to a **temporary file** next to the target (`data.json.tmp`);
2. **rename** the temp file over the target.

A rename inside one file system is atomic: other readers see either the old file or the new one, never a mix. If step 1 fails, the old file is untouched.

Two more details: make sure the folder exists first (`mkdir(dir, { recursive: true })` does nothing if it already exists), and if the write fails, delete the temp file.

### interview
To write a file safely I write to a temporary file in the same folder and then rename it over the target. Rename is atomic on the same file system, so readers see the old or the new content, never a half-written file, and a crash mid-write leaves the old file intact. I create the folder with mkdir recursive and clean up the temp file on failure.

### task
Write `saveJson(file, data)`:

- the folder of `file` is created if it is missing;
- the content is `JSON.stringify(data, null, 2)` followed by a newline;
- it is written to a temporary file first, then renamed over `file`;
- no temporary file is left behind.

### hints
1. Three calls from fs/promises in a row: one to create the folder, one to write the temporary file, one to rename it.
2. The dirname function from the path module gives the folder of the file. Build the temporary name by adding a suffix to the target's own path, so it is on the same disk.
