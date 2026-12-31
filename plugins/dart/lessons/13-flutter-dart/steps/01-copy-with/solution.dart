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
    return CartState(
      items: items ?? this.items,
      coupon: coupon != null ? coupon() : this.coupon,
      loading: loading ?? this.loading,
    );
  }

  /// A new state with `item` at the end. This state stays as it is.
  CartState addItem(String item) {
    return copyWith(items: [...items, item]);
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    if (other is! CartState) return false;
    if (other.coupon != coupon || other.loading != loading) return false;
    if (other.items.length != items.length) return false;
    for (var i = 0; i < items.length; i++) {
      if (other.items[i] != items[i]) return false;
    }
    return true;
  }

  @override
  int get hashCode => Object.hash(Object.hashAll(items), coupon, loading);
}
