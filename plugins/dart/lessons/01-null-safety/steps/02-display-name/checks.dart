import 'lab.dart';
import 'main.dart';

void checks() {
  check("Both names: 'Asha Rao'", () {
    expect(
      displayName('Asha', 'Rao'),
      'Asha Rao',
      "displayName('Asha', 'Rao')",
    );
  });
  check('A null name is left out, not a crash', () {
    expect(displayName('Asha', null), 'Asha', "displayName('Asha', null)");
    expect(displayName(null, 'Rao'), 'Rao', "displayName(null, 'Rao')");
  });
  check('Names are trimmed, and a blank name counts as missing', () {
    expect(
      displayName('  Asha ', '   '),
      'Asha',
      "displayName('  Asha ', '   ')",
    );
    expect(
      displayName(' Asha', 'Rao  '),
      'Asha Rao',
      "displayName(' Asha', 'Rao  ')",
    );
  });
  check("No name at all is 'Anonymous'", () {
    expect(displayName(null, null), 'Anonymous', 'displayName(null, null)');
    expect(displayName('', ' '), 'Anonymous', "displayName('', ' ')");
  });
  check('nameLength trims, and null is 0', () {
    expect(nameLength('  Asha '), 4, "nameLength('  Asha ')");
    expect(nameLength(null), 0, 'nameLength(null)');
  });
}
