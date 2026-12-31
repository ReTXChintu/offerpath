The same problem with another type. `Scores` owns an array of `int` and has a destructor, but no copy functions: copying one ends in a double free.

Add the **copy constructor** and the **copy assignment operator** so that a copy has its own array with the same numbers. Assignment must free the array the object had before, and `s = s` must be harmless.
