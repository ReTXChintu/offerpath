class Money:
    def __init__(self, cents, currency="USD"):
        self.cents = cents
        self.currency = currency

    def dollars(self):
        return self.cents / 100
