package report

import (
	"lab"
	"labtest"
	"strings"
)

func Checks() {
	rows := make([]Row, 1000)
	for i := range rows {
		rows[i] = Row{"product", 1000 + i}
	}
	lab.Check("The text is the same", func(t *lab.T) {
		t.Equal(CSV([]Row{{"tea", 200}, {"pen", -5}, {"चाय", 0}}), "tea,200\npen,-5\nचाय,0\n", "CSV of three rows")
		t.Equal(CSV(nil), "", "CSV of no rows")
		text := CSV(rows)
		t.Equal(strings.Count(text, "\n"), 1000, "the number of lines for 1000 rows")
		t.Ok(strings.HasSuffix(text, "\nproduct,1999\n"), "The last line for 1000 rows is wrong: %q", text[max(0, len(text)-30):])
	})
	lab.Check("Below 50 allocations for 1000 rows", func(t *lab.T) {
		n := labtest.Allocs(func() { CSV(rows) })
		t.Ok(n < 50, "CSV made %.0f allocations for 1000 rows.", n)
		t.Info("%.0f allocations", n)
	})
}
