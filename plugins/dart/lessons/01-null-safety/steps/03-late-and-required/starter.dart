int slugCalls = 0;

String makeSlug(String title) {
  slugCalls++;
  return title.trim().toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '-');
}

class Article {
  Article({required this.title, this.author}) : slug = makeSlug(title);

  final String title;
  final String? author;

  // TODO: work this out only when it is first read.
  final String slug;

  // TODO: no crash when there is no author.
  String get byline => 'by ${author!.trim()}';
}
