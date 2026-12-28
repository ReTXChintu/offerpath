import pytest

from cart import Cart


@pytest.fixture
def cart():
    c = Cart()
    c.add("pen", 250, qty=2)
    c.add("notebook", 300)
    return c


@pytest.mark.parametrize("coupon, expected", [(None, 800), ("SAVE10", 720), ("HALF", 400)])
def test_total(cart, coupon, expected):
    assert cart.total(coupon) == expected


def test_unknown_coupon_raises(cart):
    with pytest.raises(ValueError, match="unknown coupon"):
        cart.total("FREE")


def test_zero_quantity_raises(cart):
    with pytest.raises(ValueError):
        cart.add("eraser", 50, qty=0)
