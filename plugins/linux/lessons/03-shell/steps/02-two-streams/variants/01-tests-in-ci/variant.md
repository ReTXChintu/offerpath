`~/run-tests` prints its progress on stdout and its failures on stderr, and its exit code tells if all tests passed. Run it **once**, so that afterwards

1. `~/ci.log` has **both** streams, in the order in which they were written;
2. `~/result.txt` has the one word `passed` if the program succeeded, or `failed` if it didn't. Let the shell decide that by the exit code.
