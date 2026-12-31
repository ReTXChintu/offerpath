int _count = 0;

int Function() makeCounter({int start = 0, int step = 1}) {
  // One variable for every counter: they all share it.
  _count = start;
  return () {
    final current = _count;
    _count += step;
    return current;
  };
}

R Function(A) memoize<A, R>(R Function(A) fn) {
  // TODO: remember the result for each argument.
  return (A arg) => fn(arg);
}
