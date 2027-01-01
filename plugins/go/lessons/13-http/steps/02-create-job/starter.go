package api

import (
	"encoding/json"
	"net/http"
)

// maxBody is the largest body the API reads.
const maxBody = 1 << 10

type NewJob struct {
	Title  string `json:"title"`
	Salary *int   `json:"salary"` // nil when it was not given
}

// Create handles POST /jobs. save stores the job and returns its id.
func Create(save func(NewJob) int) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var in NewJob
		json.NewDecoder(r.Body).Decode(&in)
		save(in)
		w.WriteHeader(http.StatusOK)
	}
}
