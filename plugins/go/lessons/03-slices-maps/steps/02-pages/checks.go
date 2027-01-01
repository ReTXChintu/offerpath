package shop

import "lab"

func Checks() {
	lab.Check("Full pages", func(t *lab.T) {
		t.Equal(Pages([]string{"a", "b", "c", "d"}, 2), [][]string{{"a", "b"}, {"c", "d"}}, "Pages of 2 of [a b c d]")
	})
	lab.Check("The last page may be shorter", func(t *lab.T) {
		items := make([]string, 5) // no spare capacity
		copy(items, []string{"a", "b", "c", "d", "e"})
		t.Equal(Pages(items, 2), [][]string{{"a", "b"}, {"c", "d"}, {"e"}}, "Pages of 2 of [a b c d e]")
		t.Equal(Pages(items, 10), [][]string{{"a", "b", "c", "d", "e"}}, "Pages of 10 of [a b c d e]")
	})
	lab.Check("An empty list has no pages", func(t *lab.T) {
		t.Equal(len(Pages(nil, 2)), 0, "the number of pages of an empty list")
	})
	lab.Check("Appending to page 1 leaves page 2 alone", func(t *lab.T) {
		pages := Pages([]string{"a", "b", "c", "d"}, 2)
		t.Equal(len(pages), 2, "the number of pages")
		_ = append(pages[0], "X")
		t.Equal(pages[1], []string{"c", "d"}, "page 2 after append(pages[0], \"X\")")
	})
}
