package api

import (
	"encoding/json"
	"net/http"
	"strconv"
)

type Job struct {
	ID    int    `json:"id"`
	Title string `json:"title"`
	City  string `json:"city,omitempty"`
	Notes string `json:"-"` // for our own staff
}

// NewHandler serves GET /jobs/{id}. find returns false when there is no such job.
func NewHandler(find func(id int) (Job, bool)) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /jobs/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.Atoi(r.PathValue("id"))
		if err != nil {
			http.Error(w, "the id must be a number", http.StatusBadRequest)
			return
		}
		job, ok := find(id)
		if !ok {
			http.Error(w, "no such job", http.StatusNotFound)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(job)
	})
	return mux
}
