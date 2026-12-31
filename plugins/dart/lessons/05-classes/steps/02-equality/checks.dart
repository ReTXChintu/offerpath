import 'lab.dart';
import 'main.dart';

void checks() {
  check('Equal versions are ==, different ones are not', () {
    ensure(
      Version(1, 2, 3) == Version(1, 2, 3),
      'Version(1, 2, 3) == Version(1, 2, 3) should be true.',
    );
    ensure(
      Version(1, 2, 3) != Version(1, 2, 4),
      'Version(1, 2, 3) and Version(1, 2, 4) should differ.',
    );
  });
  check('Equal versions have the same hashCode', () {
    expect(
      Version(1, 2, 3).hashCode,
      Version(1, 2, 3).hashCode,
      'Version(1, 2, 3).hashCode, on two objects',
    );
  });
  check('A Set keeps one of two equal versions', () {
    final versions = {Version(1, 0, 0), Version(1, 0, 0), Version(2, 0, 0)};
    expect(versions.length, 2, 'The size of {1.0.0, 1.0.0, 2.0.0}');
  });
  check('A Map finds its value by an equal key', () {
    final notes = {Version(3, 13, 2): 'stable'};
    expect(notes[Version(3, 13, 2)], 'stable', 'notes[Version(3, 13, 2)]');
  });
  check('Versions sort by major, then minor, then patch', () {
    final versions = <Version>[
      Version(1, 10, 0),
      Version(2, 0, 0),
      Version(1, 2, 9),
      Version(1, 2, 10),
    ];
    final List<Comparable<Version>> sortable = versions;
    ensure(
      sortable.length == 4,
      'Version should implement Comparable<Version>.',
    );
    versions.sort();
    expect(versions.map((v) => '$v').toList(), [
      '1.2.9',
      '1.2.10',
      '1.10.0',
      '2.0.0',
    ], 'The sorted versions');
    expect(
      Version(1, 0, 0).compareTo(Version(1, 0, 0)),
      0,
      'compareTo of two equal versions',
    );
  });
  check("Version.parse('1.20.3') is Version(1, 20, 3)", () {
    expect(
      Version.parse('1.20.3'),
      Version(1, 20, 3),
      "Version.parse('1.20.3')",
    );
  });
  check('Version.parse throws a FormatException for bad text', () {
    for (final bad in ['1.2', '1.2.3.4', 'a.b.c', '', '1..3']) {
      expectThrows<FormatException>(
        () => Version.parse(bad),
        "Version.parse('$bad')",
      );
    }
  });
}
