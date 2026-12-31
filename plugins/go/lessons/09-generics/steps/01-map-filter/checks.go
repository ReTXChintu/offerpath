package list

import (
	"lab"
	"strconv"
	"strings"
)

type labJob struct {
	Title  string
	Remote bool
}

func Checks() {
	lab.Check("Map, also to another type", func(t *lab.T) {
		t.Equal(Map([]string{"go", "ts"}, strings.ToUpper), []string{"GO", "TS"}, "Map([go ts], strings.ToUpper)")
		t.Equal(Map([]int{1, 2, 3}, strconv.Itoa), []string{"1", "2", "3"}, "Map([1 2 3], strconv.Itoa)")
		t.Equal(len(Map(nil, strconv.Itoa)), 0, "the length of Map(nil, …)")
	})
	lab.Check("The original list doesn't change", func(t *lab.T) {
		in := []int{1, 2, 3}
		out := Map(in, func(n int) int { return n * 10 })
		t.Equal(out, []int{10, 20, 30}, "Map([1 2 3], times ten)")
		t.Equal(in, []int{1, 2, 3}, "the list that went in")
	})
	lab.Check("GroupBy with a string key", func(t *lab.T) {
		got := GroupBy([]string{"apple", "avocado", "beet"}, func(s string) string { return s[:1] })
		t.Equal(got, map[string][]string{"a": {"apple", "avocado"}, "b": {"beet"}}, "GroupBy the first letter")
	})
	lab.Check("GroupBy with structs and a bool key", func(t *lab.T) {
		a, b, c := labJob{"a", true}, labJob{"b", false}, labJob{"c", true}
		got := GroupBy([]labJob{a, b, c}, func(j labJob) bool { return j.Remote })
		t.Equal(got, map[bool][]labJob{true: {a, c}, false: {b}}, "GroupBy Remote")
	})
}
