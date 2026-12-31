({int min, int max}) minMax(List<int> numbers) {
  if (numbers.isEmpty) throw ArgumentError('numbers must not be empty');
  var min = numbers.first;
  var max = numbers.first;
  for (final n in numbers) {
    if (n < min) min = n;
    if (n > max) max = n;
  }
  return (min: min, max: max);
}

(String, int) parseEntry(String line) {
  final colon = line.indexOf(':');
  if (colon < 0) throw FormatException('Expected "name: number"', line);
  final name = line.substring(0, colon).trim();
  final count = int.tryParse(line.substring(colon + 1).trim());
  if (name.isEmpty || count == null)
    throw FormatException('Expected "name: number"', line);
  return (name, count);
}

String rangeText(List<int> numbers) {
  final (:min, :max) = minMax(numbers);
  return '$min..$max';
}
