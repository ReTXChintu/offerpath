// Give both functions the parameters the task describes.

String formatPrice(int paise) {
  return '₹${paise ~/ 100}';
}

String joinNames(List<String> names) {
  return names.join(', ');
}
