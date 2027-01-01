// The Go toolchain the pack is built from (deps/build-pack.mjs downloads it from
// go.dev). The sums are the ones go.dev publishes (https://go.dev/dl/?mode=json).
// To move to another version, change the version, the urls and the sums
// together, and bump runtime.deps.
export const GO_VERSION = '1.27.5';

const BASE = 'https://go.dev/dl';

export const GO_BUILDS = {
  'win32-x64': {
    url: `${BASE}/go${GO_VERSION}.windows-amd64.zip`,
    sha256: 'd32fac0b088b92c35df5c230fd5e8a71f3b68c5196c5c53dd349cbcb989e1847',
    goos: 'windows',
    goarch: 'amd64',
  },
  'linux-x64': {
    url: `${BASE}/go${GO_VERSION}.linux-amd64.tar.gz`,
    sha256: '174b28eaedab04ef98bf14ee72d24122d14f66fcde618c76028b61d9f88fff91',
    goos: 'linux',
    goarch: 'amd64',
  },
};

/** The two builds of the standard library in the pack: for normal programs, and with the race detector. */
export const MODES = ['plain', 'race'];
