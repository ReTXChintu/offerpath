package report

import "strconv"

type Row struct {
	Name   string
	Amount int
}

// CSV writes one line "name,amount" per row.
func CSV(rows []Row) string {
	buf := make([]byte, 0, len(rows)*24)
	for _, r := range rows {
		buf = append(buf, r.Name...)
		buf = append(buf, ',')
		buf = strconv.AppendInt(buf, int64(r.Amount), 10)
		buf = append(buf, '\n')
	}
	return string(buf)
}
