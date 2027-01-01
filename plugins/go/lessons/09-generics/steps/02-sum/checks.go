package list

import "lab"

type labPaise int

type labJob struct {
	Title string
	Score float64
}

func Checks() {
	lab.Check("Sum keeps the type and the fractions", func(t *lab.T) {
		t.Equal(Sum([]float64{0.5, 0.25}), 0.75, "Sum([0.5 0.25])")
		t.Equal(Sum([]int64{1 << 40, 1}), int64(1<<40+1), "Sum of two int64")
		t.Equal(Sum([]int{}), 0, "Sum of an empty list")
	})
	lab.Check("Sum of a type built on int", func(t *lab.T) {
		t.Equal(Sum([]labPaise{100, 250}), labPaise(350), "Sum of two amounts in paise")
	})
	lab.Check("MaxBy with a float, a string and a negative value", func(t *lab.T) {
		jobs := []labJob{{"a", 0.2}, {"c", 0.9}, {"b", 0.4}}
		best, ok := MaxBy(jobs, func(j labJob) float64 { return j.Score })
		t.Equal(best, jobs[1], "the job with the best score")
		t.Equal(ok, true, "the second result")
		last, _ := MaxBy(jobs, func(j labJob) string { return j.Title })
		t.Equal(last.Title, "c", "the last title in the alphabet")
		n, _ := MaxBy([]int{-5, -2, -9}, func(n int) int { return n })
		t.Equal(n, -2, "MaxBy of [-5 -2 -9]")
	})
	lab.Check("Equal values: the first; an empty list: false", func(t *lab.T) {
		best, _ := MaxBy([]labJob{{"a", 1}, {"b", 1}}, func(j labJob) float64 { return j.Score })
		t.Equal(best.Title, "a", "the winner of two equal jobs")
		_, ok := MaxBy(nil, func(j labJob) float64 { return j.Score })
		t.Equal(ok, false, "the second result for an empty list")
	})
}
