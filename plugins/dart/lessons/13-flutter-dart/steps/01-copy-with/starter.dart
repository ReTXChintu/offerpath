class CartState {
  const CartState({this.items = const [], this.coupon, this.loading = false});

  final List<String> items;
  final String? coupon;
  final bool loading;

  /// A copy with some fields replaced. `coupon` is a function, so that
  /// `coupon: () => null` can clear it.
  CartState copyWith({
    List<String>? items,
    String? Function()? coupon,
    bool? loading,
  }) {
    // TODO
    return this;
  }

  /// A new state with `item` at the end. This state stays as it is.
  CartState addItem(String item) {
    items.add(item);
    return this;
  }

  // TODO: == and hashCode.
}
