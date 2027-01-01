package db

import "lab"

func Checks() {
	lab.Check("At most `limit` ids in each, and none is lost", func(t *lab.T) {
		t.Equal(Batches([]int{1, 2, 3, 4}, 2), [][]int{{1, 2}, {3, 4}}, "Batches([1 2 3 4], 2)")
		t.Equal(Batches([]int{1, 2, 3, 4, 5}, 2), [][]int{{1, 2}, {3, 4}, {5}}, "Batches([1 2 3 4 5], 2)")
		t.Equal(len(Batches(nil, 2)), 0, "the number of batches of an empty list")
	})
	lab.Check("No copies of the ids", func(t *lab.T) {
		ids := []int{1, 2, 3, 4}
		b := Batches(ids, 2)
		t.Equal(len(b), 2, "the number of batches")
		t.Ok(&b[1][0] == &ids[2], "The second batch has its own memory: the ids were copied.")
	})
	lab.Check("Appending to a batch leaves the next one alone", func(t *lab.T) {
		b := Batches([]int{1, 2, 3, 4}, 2)
		t.Equal(len(b), 2, "the number of batches")
		_ = append(b[0], 99)
		t.Equal(b[1], []int{3, 4}, "batch 2 after append(batch1, 99)")
	})
}
