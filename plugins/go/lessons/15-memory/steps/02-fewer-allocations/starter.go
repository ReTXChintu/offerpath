package report

import "fmt"

type Row struct {
	Name   string
	Amount int
}

// CSV writes one line "name,amount" per row.
func CSV(rows []Row) string {
	text := ""
	for _, r := range rows {
		text += fmt.Sprintf("%s,%d\n", r.Name, r.Amount)
	}
	return text
}
