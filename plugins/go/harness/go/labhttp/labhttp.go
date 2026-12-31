// Package labhttp gives checks an HTTP server without a network.
package labhttp

import (
	"io"
	"lab"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type tb struct {
	testing.TB
	t *lab.T
}

func (b tb) Helper()                           {}
func (b tb) Cleanup(f func())                  { b.t.Cleanup(f) }
func (b tb) Errorf(format string, args ...any) { b.t.Failf(format, args...) }
func (b tb) Logf(format string, args ...any)   {}
func (b tb) Fatalf(format string, args ...any) { b.t.Fatalf(format, args...) }

// Server starts a handler on an in-memory network, which also works in a
// Bubble. Close it before the bubble ends.
func Server(t *lab.T, handler http.Handler) *httptest.Server {
	return httptest.NewTestServer(tb{t: t}, handler)
}

// Do sends one request straight to a handler. Headers are "Name: value".
func Do(handler http.Handler, method, target, body string, headers ...string) *httptest.ResponseRecorder {
	var r io.Reader
	if body != "" {
		r = strings.NewReader(body)
	}
	req := httptest.NewRequest(method, target, r)
	for _, h := range headers {
		name, value, _ := strings.Cut(h, ": ")
		req.Header.Set(name, value)
	}
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	return rec
}
