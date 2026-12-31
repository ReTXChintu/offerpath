import 'dart:convert';

import 'lab.dart';
import 'main.dart';

void checks() {
  check('parseUser reads decoded JSON', () {
    final json = jsonDecode(
      '{"name": "Asha", "age": 31, "tags": ["dart", "flutter"], "city": "Pune"}',
    );
    final user = parseUser(json);
    ensure(user != null, 'parseUser returned null for a valid user.');
    expect(user?.name, 'Asha', 'name');
    expect(user?.age, 31, 'age');
    expect(user?.tags, ['dart', 'flutter'], 'tags');
  });
  check('Missing tags, or tags that are not a list, give an empty list', () {
    expect(
      parseUser({'name': 'Ravi', 'age': 40})?.tags,
      <String>[],
      'tags when the key is missing',
    );
    expect(
      parseUser({'name': 'Ravi', 'age': 40, 'tags': 'dart'})?.tags,
      <String>[],
      'tags when it is a String',
    );
  });
  check('Only the strings in tags are kept', () {
    final json = jsonDecode(
      '{"name": "Meera", "age": 25, "tags": ["dart", 7, null, "sql"]}',
    );
    expect(parseUser(json)?.tags, [
      'dart',
      'sql',
    ], 'tags of ["dart", 7, null, "sql"]');
  });
  check('A wrong shape gives null and never throws', () {
    final bad = <Object?>[
      null,
      'Asha',
      42,
      <Object?>[],
      {'name': 'Asha'},
      {'name': 'Asha', 'age': '31'},
      {'name': 31, 'age': 31},
      {'name': '', 'age': 31},
      {'name': 'Asha', 'age': -1},
      {'name': 'Asha', 'age': 31.5},
    ];
    for (final json in bad) {
      expect(parseUser(json), null, 'parseUser(${show(json)})');
    }
  });
  check('describeEvent: a click and a key', () {
    expect(
      describeEvent(['click', 3, 4]),
      'click at 3,4',
      "describeEvent(['click', 3, 4])",
    );
    expect(
      describeEvent(['key', 'Enter']),
      'key Enter',
      "describeEvent(['key', 'Enter'])",
    );
  });
  check('describeEvent: scroll up and down, with an int or a double', () {
    expect(
      describeEvent({'type': 'scroll', 'dy': 12}),
      'scroll down',
      "dy: 12",
    );
    expect(
      describeEvent({'type': 'scroll', 'dy': -0.5}),
      'scroll up',
      "dy: -0.5",
    );
    expect(
      describeEvent(jsonDecode('{"type": "scroll", "dy": -3, "dx": 0}')),
      'scroll up',
      'decoded JSON with dy: -3',
    );
  });
  check("describeEvent: anything else is 'unknown'", () {
    final others = <Object?>[
      null,
      'click',
      ['click', 3],
      ['click', '3', '4'],
      ['key', 13],
      {'type': 'scroll'},
      {'type': 'zoom', 'dy': 1},
    ];
    for (final event in others) {
      expect(describeEvent(event), 'unknown', 'describeEvent(${show(event)})');
    }
  });
}
