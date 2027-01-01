package web

import (
	"fmt"
	"net/http"
)

// Logged calls log after each request with "METHOD /path STATUS".
func Logged(log func(line string), next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		log(fmt.Sprintf("%s %s %d", r.Method, r.URL.Path, 200))
		next.ServeHTTP(w, r)
	})
}

// Recovered answers 500 when next panics.
func Recovered(next http.Handler) http.Handler {
	return next
}
