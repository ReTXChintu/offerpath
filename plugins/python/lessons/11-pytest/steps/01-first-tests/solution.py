import pytest

from slug import slugify


def test_lower_case_and_one_dash_per_gap():
    assert slugify("Senior  Python & Django Dev") == "senior-python-django-dev"


def test_no_dashes_at_the_ends():
    assert slugify("  ¡Hello, World!  ") == "hello-world"


@pytest.mark.parametrize("title", ["", "   "])
def test_empty_title_raises(title):
    with pytest.raises(ValueError):
        slugify(title)


def test_cut_to_max_length():
    assert slugify("one two three", max_length=7) == "one-two"
