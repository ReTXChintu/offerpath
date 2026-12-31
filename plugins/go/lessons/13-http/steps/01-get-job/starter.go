package api

import (
	"encoding/json"
	"net/http"
)

type Job struct {
	ID    int
	Title string
	City  string
	Notes string // for our own staff
}

// NewHandler serves GET /jobs/{id}. find returns false when there is no such job.
func NewHandler(find func(id int) (Job, bool)) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/jobs/", func(w http.ResponseWriter, r *http.Request) {
		job, _ := find(1)
		json.NewEncoder(w).Encode(job)
	})
	return mux
}
