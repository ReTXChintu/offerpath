package tags

import (
	"lab"
	"slices"
)

func Checks() {
	list := []string{"go", "node", "go", "sql", "go", "node", "css", "aws"}
	lab.Check("The most frequent first", func(t *lab.T) {
		for range 20 {
			t.Equal(Top(slices.Clone(list), 2), []string{"go", "node"}, "Top(tags, 2)")
		}
	})
	lab.Check("Equal counts in alphabetical order, the same every time", func(t *lab.T) {
		for range 20 {
			t.Equal(Top(slices.Clone(list), 4), []string{"go", "node", "aws", "css"}, "Top(tags, 4)")
		}
	})
	lab.Check("Fewer tags than n: all of them", func(t *lab.T) {
		t.Equal(Top([]string{"b", "a", "b"}, 10), []string{"b", "a"}, `Top([]string{"b", "a", "b"}, 10)`)
		t.Equal(len(Top(nil, 3)), 0, "the number of tags in Top(nil, 3)")
	})
	lab.Check("The caller's list keeps its order", func(t *lab.T) {
		mine := slices.Clone(list)
		Top(mine, 2)
		t.Equal(mine, list, "the list after Top")
	})
}
