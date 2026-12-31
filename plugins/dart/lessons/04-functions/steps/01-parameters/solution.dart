String formatPrice(int paise, {String symbol = '₹', bool showPaise = true}) {
  final rupees = paise ~/ 100;
  if (!showPaise) return '$symbol$rupees';
  final rest = (paise % 100).toString().padLeft(2, '0');
  return '$symbol$rupees.$rest';
}

String joinNames(
  List<String> names, [
  String separator = ', ',
  String last = ' and ',
]) {
  if (names.isEmpty) return '';
  if (names.length == 1) return names.first;
  final head = names.sublist(0, names.length - 1).join(separator);
  return '$head$last${names.last}';
}
