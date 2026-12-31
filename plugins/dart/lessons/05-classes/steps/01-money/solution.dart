class Money {
  const Money(this.paise);

  const Money.zero() : paise = 0;

  const Money.rupees(int rupees, [int paise = 0])
    : paise = rupees * 100 + paise;

  factory Money.parse(String text) {
    final parts = text.trim().split('.');
    if (parts.length > 2) throw FormatException('Not an amount', text);
    final rupees = int.tryParse(parts[0]);
    if (rupees == null || rupees < 0)
      throw FormatException('Not an amount', text);
    if (parts.length == 1) return Money.rupees(rupees);
    final paise = int.tryParse(parts[1]);
    if (parts[1].length != 2 || paise == null || paise < 0) {
      throw FormatException('The paise need two digits', text);
    }
    return Money.rupees(rupees, paise);
  }

  final int paise;

  int get rupees => paise ~/ 100;

  Money operator +(Money other) => Money(paise + other.paise);

  @override
  String toString() => '₹$rupees.${(paise % 100).toString().padLeft(2, '0')}';
}
