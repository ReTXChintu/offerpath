import 'lab.dart';
import 'main.dart';

void checks() {
  check('Money(paise) is a const constructor', () {
    const a = Money(1250);
    const b = Money(1250);
    expect(a.paise, 1250, 'const Money(1250).paise');
    ensure(
      identical(a, b),
      'Two const Money(1250) should be one and the same object.',
    );
  });
  check('Money.zero() is 0 paise', () {
    expect(const Money.zero().paise, 0, 'const Money.zero().paise');
  });
  check('Money.rupees(12, 50) is 1250 paise', () {
    expect(Money.rupees(12, 50).paise, 1250, 'Money.rupees(12, 50).paise');
    expect(Money.rupees(12).paise, 1200, 'Money.rupees(12).paise');
  });
  check("Money.parse reads '1299.50' and '1299'", () {
    expect(
      Money.parse('1299.50').paise,
      129950,
      "Money.parse('1299.50').paise",
    );
    expect(Money.parse('1299').paise, 129900, "Money.parse('1299').paise");
    expect(Money.parse(' 0.05 ').paise, 5, "Money.parse(' 0.05 ').paise");
  });
  check('Money.parse throws a FormatException for anything else', () {
    for (final bad in ['abc', '12.5', '1.2.3', '', '12.ab', '12.345']) {
      expectThrows<FormatException>(
        () => Money.parse(bad),
        "Money.parse('$bad')",
      );
    }
  });
  check('rupees, + and toString()', () {
    final total = Money.rupees(1299, 50) + const Money(250);
    expect(total.paise, 130200, '(₹1299.50 + ₹2.50).paise');
    expect(total.rupees, 1302, '(₹1299.50 + ₹2.50).rupees');
    expect('$total', '₹1302.00', 'toString() of the sum');
    expect('${const Money(5)}', '₹0.05', 'toString() of 5 paise');
  });
}
