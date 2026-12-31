import 'lab.dart';
import 'main.dart';

void checks() {
  check("formatPrice(129950) is '₹1299.50'", () {
    expect(formatPrice(129950), '₹1299.50', 'formatPrice(129950)');
  });
  check('The paise always have two digits', () {
    expect(formatPrice(500), '₹5.00', 'formatPrice(500)');
    expect(formatPrice(1205), '₹12.05', 'formatPrice(1205)');
    expect(formatPrice(7), '₹0.07', 'formatPrice(7)');
  });
  check('showPaise: false leaves the paise out', () {
    expect(
      formatPrice(129950, showPaise: false),
      '₹1299',
      'formatPrice(129950, showPaise: false)',
    );
  });
  check('symbol replaces the rupee sign', () {
    expect(
      formatPrice(500, symbol: r'$'),
      r'$5.00',
      r"formatPrice(500, symbol: '$')",
    );
    expect(
      formatPrice(500, showPaise: false, symbol: 'EUR '),
      'EUR 5',
      "formatPrice(500, showPaise: false, symbol: 'EUR ')",
    );
  });
  check('joinNames: none, one and two names', () {
    expect(joinNames([]), '', 'joinNames([])');
    expect(joinNames(['Asha']), 'Asha', "joinNames(['Asha'])");
    expect(
      joinNames(['Asha', 'Ravi']),
      'Asha and Ravi',
      "joinNames(['Asha', 'Ravi'])",
    );
  });
  check('joinNames: three names, with the defaults', () {
    expect(
      joinNames(['Asha', 'Ravi', 'Meera']),
      'Asha, Ravi and Meera',
      "joinNames(['Asha', 'Ravi', 'Meera'])",
    );
  });
  check('joinNames: your own separator and last word', () {
    expect(
      joinNames(['a', 'b', 'c'], ' / '),
      'a / b and c',
      "joinNames(['a', 'b', 'c'], ' / ')",
    );
    expect(
      joinNames(['a', 'b', 'c'], ' / ', ' or '),
      'a / b or c',
      "joinNames(['a', 'b', 'c'], ' / ', ' or ')",
    );
  });
}
