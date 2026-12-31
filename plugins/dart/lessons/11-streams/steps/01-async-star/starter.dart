Stream<int> countdown(
  int from, {
  Duration every = const Duration(seconds: 1),
}) async* {
  // TODO: wait `every` between the numbers, and end with 0.
  for (var n = from; n > 0; n--) {
    yield n;
  }
}

Future<int> sumStream(Stream<int> numbers) async {
  // TODO: add up every number the stream gives.
  return 0;
}
