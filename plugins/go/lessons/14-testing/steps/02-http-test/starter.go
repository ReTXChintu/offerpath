// ==== file: quota.go ====
package api

import (
	"encoding/json"
	"net/http"
	"sync"
)

// Quota gives every user `limit` calls. POST /quota uses one of them.
func Quota(limit int) http.Handler {
	var mu sync.Mutex
	used := map[string]int{}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user := r.Header.Get("X-User")
		if user == "" {
			http.Error(w, "who are you?", http.StatusUnauthorized)
			return
		}
		mu.Lock()
		defer mu.Unlock()
		if used[user] >= limit {
			w.Header().Set("Retry-After", "60")
			http.Error(w, "no calls left", http.StatusTooManyRequests)
			return
		}
		used[user]++
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]int{"left": limit - used[user]})
	})
}
// ==== file: quota_test.go ====
package api

import (
	"net/http/httptest"
	"testing"
)

func TestQuota(t *testing.T) {
	h := Quota(3)
	req := httptest.NewRequest("POST", "/quota", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 401 {
		t.Errorf("without a user: status %d, want 401", rec.Code)
	}
}
