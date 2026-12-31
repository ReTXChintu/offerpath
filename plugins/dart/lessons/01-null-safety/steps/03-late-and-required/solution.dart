int slugCalls = 0;

String makeSlug(String title) {
  slugCalls++;
  return title.trim().toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '-');
}

class Article {
  Article({required this.title, this.author});

  final String title;
  final String? author;

  // Runs on the first read, then the value is kept.
  late final String slug = makeSlug(title);

  String get byline {
    final name = author;
    if (name == null) return 'Unknown author';
    return 'by ${name.trim()}';
  }
}
