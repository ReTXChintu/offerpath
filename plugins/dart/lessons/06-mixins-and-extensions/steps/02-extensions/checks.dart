import 'lab.dart';
import 'main.dart';

void checks() {
  check("'dart'.capitalized is 'Dart'", () {
    expect('dart'.capitalized, 'Dart', "'dart'.capitalized");
    expect(
      'hello World'.capitalized,
      'Hello World',
      "'hello World'.capitalized",
    );
  });
  check('capitalized leaves an empty text and a capital alone', () {
    expect(''.capitalized, '', "''.capitalized");
    expect('Dart'.capitalized, 'Dart', "'Dart'.capitalized");
  });
  check('truncate cuts a long text and adds three dots', () {
    expect('Hello world'.truncate(5), 'Hello...', "'Hello world'.truncate(5)");
  });
  check('truncate leaves a text that fits alone', () {
    expect('Hello'.truncate(5), 'Hello', "'Hello'.truncate(5)");
    expect('Hi'.truncate(5), 'Hi', "'Hi'.truncate(5)");
  });
  check('isBlank works on null, empty text and spaces', () {
    const String? missing = null;
    expect(missing.isBlank, true, 'null.isBlank');
    expect(''.isBlank, true, "''.isBlank");
    expect('   '.isBlank, true, "'   '.isBlank");
    expect(' a '.isBlank, false, "' a '.isBlank");
  });
  check('chunked splits a list into pieces', () {
    expect([1, 2, 3, 4, 5].chunked(2), [
      [1, 2],
      [3, 4],
      [5],
    ], '[1, 2, 3, 4, 5].chunked(2)');
    expect(['a', 'b', 'c'].chunked(3), [
      ['a', 'b', 'c'],
    ], "['a', 'b', 'c'].chunked(3)");
    expect(['a', 'b', 'c'].chunked(5), [
      ['a', 'b', 'c'],
    ], "['a', 'b', 'c'].chunked(5)");
    expect(<int>[].chunked(2), <List<int>>[], '<int>[].chunked(2)');
  });
  check('chunked keeps the item type and refuses a size below 1', () {
    final List<List<String>> pieces = ['a', 'b', 'c'].chunked(2);
    expect(pieces.last, ['c'], 'The last piece');
    expectThrows<ArgumentError>(() => [1, 2].chunked(0), '[1, 2].chunked(0)');
  });
}
