int Function() makeCounter({int start = 0, int step = 1}) {
  var count = start;
  return () {
    final current = count;
    count += step;
    return current;
  };
}

R Function(A) memoize<A, R>(R Function(A) fn) {
  final cache = <A, R>{};
  return (A arg) {
    if (cache.containsKey(arg)) return cache[arg] as R;
    final result = fn(arg);
    cache[arg] = result;
    return result;
  };
}
