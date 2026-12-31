// The MySQL server the pack ships (deps/build-pack.mjs downloads it from
// Oracle's own server). The sha256 values were taken from downloads whose
// signature (<url>.asc) was checked against MySQL's release key
// BCA4 3417 C3B4 85DD 128E C6D4 B7B3 B788 A8D3 785C. To move to another version,
// change the version, the urls and the sums together, and bump runtime.deps.
export const MYSQL_VERSION = '8.4.11';

const BASE = 'https://cdn.mysql.com/archives/mysql-8.4';

export const MYSQL_BUILDS = {
  'win32-x64': {
    url: `${BASE}/mysql-${MYSQL_VERSION}-winx64.zip`,
    sha256: 'a492371d687d2bab088b0062581144a0044b8964baefdf4faa579292b423d25c',
    dir: `mysql-${MYSQL_VERSION}-winx64`,
    // What mysqld needs to run the lab; no debug symbols, client tools, plugins or word lists.
    keep: [
      'bin/mysqld.exe',
      'bin/abseil_dll.dll',
      'bin/jemalloc.dll',
      'bin/libcrypto-3-x64.dll',
      'bin/libprotobuf-lite.dll',
      'bin/libssl-3-x64.dll',
      'lib/private/icudt*',
      'share/charsets',
      'share/english',
      'LICENSE',
      'README',
    ],
  },
  'linux-x64': {
    url: `${BASE}/mysql-${MYSQL_VERSION}-linux-glibc2.28-x86_64-minimal.tar.xz`,
    sha256: '383f54e124d5f325d67f0c6912a8f96814eedc761a17ea30112e52fa4cc6b143',
    dir: `mysql-${MYSQL_VERSION}-linux-glibc2.28-x86_64-minimal`,
    keep: ['bin/mysqld', 'lib/private', 'share/charsets', 'share/english', 'LICENSE', 'README'],
  },
};

/** The server program inside the pack's mysql folder. */
export const MYSQLD = process.platform === 'win32' ? 'bin/mysqld.exe' : 'bin/mysqld';
