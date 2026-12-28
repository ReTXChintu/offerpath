class Money:
    def __init__(self, cents, currency="USD"):
        self.cents = cents
        self.currency = currency

    def __repr__(self):
        return f"Money({self.cents}, {self.currency!r})"

    def __eq__(self, other):
        if not isinstance(other, Money):
            return NotImplemented
        return self.cents == other.cents and self.currency == other.currency

    def __add__(self, other):
        if self.currency != other.currency:
            raise ValueError(f"Can't add {self.currency} and {other.currency}")
        return Money(self.cents + other.cents, self.currency)

    @property
    def dollars(self):
        return self.cents / 100
