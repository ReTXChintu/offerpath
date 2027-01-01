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
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

// call sends one request; an empty user sends no header.
func call(h http.Handler, user string) *httptest.ResponseRecorder {
	req := httptest.NewRequest("POST", "/quota", nil)
	if user != "" {
		req.Header.Set("X-User", user)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

// left checks a good answer and returns the number in it.
func left(t *testing.T, rec *httptest.ResponseRecorder) int {
	t.Helper()
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d, want 200", rec.Code)
	}
	var body struct{ Left int }
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("the body is not JSON: %q", rec.Body)
	}
	return body.Left
}

func TestQuotaCountsDown(t *testing.T) {
	h := Quota(3)
	for _, want := range []int{2, 1, 0} {
		rec := call(h, "asha")
		if got := left(t, rec); got != want {
			t.Errorf("left = %d, want %d", got, want)
		}
		if ct := rec.Result().Header.Get("Content-Type"); ct != "application/json" {
			t.Errorf("Content-Type = %q", ct)
		}
	}
}

func TestQuotaIsPerUser(t *testing.T) {
	h := Quota(3)
	call(h, "asha")
	if got := left(t, call(h, "ravi")); got != 2 {
		t.Errorf("another user has %d left, want 2", got)
	}
}

func TestQuotaNoneLeft(t *testing.T) {
	h := Quota(1)
	call(h, "asha")
	rec := call(h, "asha")
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("status %d, want 429", rec.Code)
	}
	if got := rec.Result().Header.Get("Retry-After"); got != "60" {
		t.Errorf("Retry-After = %q, want 60", got)
	}
}

func TestQuotaNeedsAUser(t *testing.T) {
	h := Quota(3)
	if rec := call(h, ""); rec.Code != http.StatusUnauthorized {
		t.Errorf("status %d, want 401", rec.Code)
	}
	if got := left(t, call(h, "asha")); got != 2 {
		t.Errorf("after a call without a user: %d left, want 2", got)
	}
}
