Stream<int> countdown(
  int from, {
  Duration every = const Duration(seconds: 1),
}) async* {
  for (var n = from; n >= 0; n--) {
    yield n;
    if (n > 0) await Future<void>.delayed(every);
  }
}

Future<int> sumStream(Stream<int> numbers) async {
  var total = 0;
  await for (final n in numbers) {
    total += n;
  }
  return total;
}
