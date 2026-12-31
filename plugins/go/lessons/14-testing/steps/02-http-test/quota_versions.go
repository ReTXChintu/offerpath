package api

import (
	"encoding/json"
	"net/http"
	"sync"
)

// labVersion is the version of Quota that runs: 0 is the correct one.
var labVersion int

func Quota(limit int) http.Handler {
	var mu sync.Mutex
	used := map[string]int{}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user := r.Header.Get("X-User")
		if user == "" && labVersion != 1 {
			http.Error(w, "who are you?", http.StatusUnauthorized)
			return
		}
		if labVersion == 2 {
			user = "everybody"
		}
		mu.Lock()
		defer mu.Unlock()
		if used[user] >= limit && labVersion != 3 {
			if labVersion != 4 {
				w.Header().Set("Retry-After", "60")
			}
			http.Error(w, "no calls left", http.StatusTooManyRequests)
			return
		}
		left := limit - used[user]
		if labVersion != 5 {
			left--
		}
		used[user]++
		if labVersion != 6 {
			w.Header().Set("Content-Type", "application/json")
		}
		json.NewEncoder(w).Encode(map[string]int{"left": left})
	})
}
