import 'lab.dart';
import 'main.dart';

String text(Result<Object?> result) => switch (result) {
  Ok(:final value) => 'Ok(${show(value)})',
  Err(:final message) => 'Err($message)',
};

void checks() {
  check('map changes the value of an Ok', () {
    expect(
      text(const Ok(2).map((n) => n * 10)),
      'Ok(20)',
      'Ok(2).map((n) => n * 10)',
    );
  });
  check('map can change the type: an int becomes a String', () {
    final Result<String> mapped = const Ok(3).map((n) => 'n=$n');
    expect(text(mapped), "Ok('n=3')", "Ok(3).map((n) => 'n=\$n')");
    expectType<Ok<String>>(mapped, 'The mapped result');
  });
  check('map leaves an Err alone and does not call the function', () {
    var called = false;
    final mapped = const Err<int>('bad').map((n) {
      called = true;
      return n * 10;
    });
    expect(text(mapped), 'Err(bad)', "Err('bad').map(...)");
    expect(called, false, 'Whether the function was called for an Err');
  });
  check('getOrElse gives the value, or the fallback for an Err', () {
    expect(const Ok(5).getOrElse(0), 5, 'Ok(5).getOrElse(0)');
    expect(const Err<int>('bad').getOrElse(0), 0, "Err('bad').getOrElse(0)");
  });
  check('parseAge accepts whole numbers from 0 to 150', () {
    expect(text(parseAge('30')), 'Ok(30)', "parseAge('30')");
    expect(text(parseAge(' 0 ')), 'Ok(0)', "parseAge(' 0 ')");
    expect(text(parseAge('150')), 'Ok(150)', "parseAge('150')");
  });
  check('parseAge says why it failed', () {
    expect(text(parseAge('abc')), 'Err(not a number)', "parseAge('abc')");
    expect(text(parseAge('30.5')), 'Err(not a number)', "parseAge('30.5')");
    expect(text(parseAge('-1')), 'Err(out of range)', "parseAge('-1')");
    expect(text(parseAge('151')), 'Err(out of range)', "parseAge('151')");
  });
  check('The parts chain: parse, map, fall back', () {
    expect(
      parseAge('41').map((age) => age + 1).getOrElse(-1),
      42,
      "parseAge('41'), plus one",
    );
    expect(
      parseAge('old').map((age) => age + 1).getOrElse(-1),
      -1,
      "parseAge('old'), plus one",
    );
  });
}
