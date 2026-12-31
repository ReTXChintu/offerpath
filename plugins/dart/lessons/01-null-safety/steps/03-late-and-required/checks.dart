import 'lab.dart';
import 'main.dart';

void checks() {
  check('Creating an article does not work out the slug', () {
    slugCalls = 0;
    Article(title: 'Sound Null Safety');
    expect(slugCalls, 0, 'Calls to makeSlug after creating an article');
  });
  check('The first read works it out', () {
    slugCalls = 0;
    final article = Article(title: 'Sound Null Safety');
    expect(article.slug, 'sound-null-safety', 'article.slug');
    expect(slugCalls, 1, 'Calls to makeSlug after one read');
  });
  check('Reading it again reuses the value', () {
    slugCalls = 0;
    final article = Article(title: 'Late and Lazy');
    final first = article.slug;
    final second = article.slug;
    expect(second, first, 'The second read');
    expect(slugCalls, 1, 'Calls to makeSlug after two reads');
  });
  check("byline with an author is trimmed: 'by Asha'", () {
    expect(Article(title: 'T', author: ' Asha ').byline, 'by Asha', 'byline');
  });
  check("byline without an author is 'Unknown author'", () {
    expect(Article(title: 'T').byline, 'Unknown author', 'byline');
  });
}
