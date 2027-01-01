package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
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
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBody))
		dec.DisallowUnknownFields()
		var in NewJob
		if err := dec.Decode(&in); err != nil {
			var tooLarge *http.MaxBytesError
			if errors.As(err, &tooLarge) {
				http.Error(w, "the body is too large", http.StatusRequestEntityTooLarge)
				return
			}
			http.Error(w, "the body is not a valid job", http.StatusBadRequest)
			return
		}
		in.Title = strings.TrimSpace(in.Title)
		if in.Title == "" {
			http.Error(w, "title is required", http.StatusUnprocessableEntity)
			return
		}
		if in.Salary != nil && *in.Salary <= 0 {
			http.Error(w, "salary must be above 0", http.StatusUnprocessableEntity)
			return
		}
		w.Header().Set("Location", fmt.Sprintf("/jobs/%d", save(in)))
		w.WriteHeader(http.StatusCreated)
	}
}
