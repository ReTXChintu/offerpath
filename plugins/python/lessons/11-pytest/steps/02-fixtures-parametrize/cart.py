class Cart:
    COUPONS = {"SAVE10": 10, "HALF": 50}

    def __init__(self):
        self.lines = []

    def add(self, name, price, qty=1):
        if qty < 1:
            raise ValueError("qty must be at least 1")
        self.lines.append((name, price, qty))

    def total(self, coupon=None):
        subtotal = sum(price * qty for _, price, qty in self.lines)
        if coupon is None:
            return subtotal
        if coupon not in self.COUPONS:
            raise ValueError(f"unknown coupon {coupon}")
        return subtotal * (100 - self.COUPONS[coupon]) // 100
