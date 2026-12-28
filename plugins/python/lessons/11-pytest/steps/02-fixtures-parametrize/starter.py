import pytest

from cart import Cart


def test_total():
    cart = Cart()
    cart.add("pen", 250, qty=2)
    cart.add("notebook", 300)
    assert cart.total() == 800
