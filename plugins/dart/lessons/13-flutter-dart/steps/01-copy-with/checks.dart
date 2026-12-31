import 'lab.dart';
import 'main.dart';

String text(CartState s) =>
    'items ${s.items}, coupon ${s.coupon}, loading ${s.loading}';

void checks() {
  check('copyWith replaces only what is passed', () {
    const state = CartState(items: ['pen'], coupon: 'SAVE10');
    final loading = state.copyWith(loading: true);
    expect(
      text(loading),
      'items [pen], coupon SAVE10, loading true',
      'copyWith(loading: true)',
    );
    final refilled = state.copyWith(items: ['ink', 'pad']);
    expect(
      text(refilled),
      'items [ink, pad], coupon SAVE10, loading false',
      "copyWith(items: ['ink', 'pad'])",
    );
    expect(
      text(state),
      'items [pen], coupon SAVE10, loading false',
      'The original state afterwards',
    );
  });
  check('coupon: a function sets it, and () => null clears it', () {
    const state = CartState(coupon: 'SAVE10');
    expect(
      state.copyWith(coupon: () => 'FREESHIP').coupon,
      'FREESHIP',
      "copyWith(coupon: () => 'FREESHIP')",
    );
    expect(
      state.copyWith(coupon: () => null).coupon,
      null,
      'copyWith(coupon: () => null)',
    );
    expect(
      state.copyWith(loading: true).coupon,
      'SAVE10',
      'The coupon when it is left out',
    );
  });
  check('addItem returns a new state with the item at the end', () {
    const empty = CartState();
    final one = empty.addItem('pen');
    final two = one.addItem('ink');
    expect(two.items, ['pen', 'ink'], 'The items after two addItem calls');
    ensure(
      !identical(one, two),
      'addItem returned the same state object. It must return a new one.',
    );
  });
  check('addItem leaves the old state and its list alone', () {
    final list = ['pen'];
    final state = CartState(items: list);
    final next = state.addItem('ink');
    expect(state.items, ['pen'], 'The items of the old state');
    expect(list, ['pen'], 'The list the old state was made with');
    ensure(
      !identical(next.items, state.items),
      'The new state shares its list with the old state.',
    );
  });
  check('addItem keeps the coupon and loading', () {
    const state = CartState(coupon: 'SAVE10', loading: true);
    expect(
      text(state.addItem('pen')),
      'items [pen], coupon SAVE10, loading true',
      "addItem('pen')",
    );
  });
  check(
    'Two states with the same values are equal, with the same hashCode',
    () {
      final a = CartState(items: ['pen', 'ink'], coupon: 'SAVE10');
      final b = CartState(items: ['pen', 'ink'], coupon: 'SAVE10');
      ensure(
        a == b,
        'Two states with the same items, coupon and loading should be equal.',
      );
      expect(a.hashCode, b.hashCode, 'The hashCode of two equal states');
      ensure(
        a == a.copyWith(),
        'state.copyWith() with no arguments should equal the state.',
      );
    },
  );
  check('States that differ in one thing are not equal', () {
    final base = CartState(items: ['pen', 'ink'], coupon: 'SAVE10');
    ensure(
      base != base.copyWith(loading: true),
      'A different loading should make the states differ.',
    );
    ensure(
      base != base.copyWith(coupon: () => null),
      'A different coupon should make the states differ.',
    );
    ensure(
      base != base.copyWith(items: ['ink', 'pen']),
      'The same items in another order should differ.',
    );
    ensure(
      base != base.addItem('pad'),
      'One more item should make the states differ.',
    );
  });
}
