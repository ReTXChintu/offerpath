package web

import (
	"fmt"
	"lab"
	"labhttp"
	"net/http"
)

func Checks() {
	var lines []string
	log := func(line string) { lines = append(lines, line) }
	lab.Check("The log has the real status", func(t *lab.T) {
		h := Logged(log, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { http.Error(w, "no such job", 404) }))
		res := labhttp.Do(h, "GET", "/jobs", "")
		t.Equal(lines, []string{"GET /jobs 404"}, "the log")
		t.Equal(res.Code, 404, "the status that the client got")
		t.Equal(res.Body.String(), "no such job\n", "the body that the client got")
	})
	lab.Check("No status set means 200", func(t *lab.T) {
		h := Logged(log, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, "ok") }))
		res := labhttp.Do(h, "POST", "/jobs", "{}")
		t.Equal(lines, []string{"POST /jobs 200"}, "the log")
		t.Equal(res.Body.String(), "ok", "the body")
	})
	lab.Check("It logs after the request, not before", func(t *lab.T) {
		h := Logged(log, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { log("handler") }))
		labhttp.Do(h, "GET", "/", "")
		t.Equal(lines, []string{"handler", "GET / 200"}, "the order")
	})
	lab.Check("A panic becomes a 500", func(t *lab.T) {
		h := Recovered(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { panic("nil map") }))
		var res int
		if p := lab.Panicked(func() { res = labhttp.Do(h, "GET", "/", "").Code }); p != nil {
			t.Fatalf("The panic %q got out of Recovered.", p)
		}
		t.Equal(res, 500, "the status")
	})
	lab.Check("Without a panic Recovered changes nothing", func(t *lab.T) {
		h := Recovered(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) }))
		t.Equal(labhttp.Do(h, "GET", "/", "").Code, 204, "the status")
	})
	lab.Check("Both together: the panic is logged as 500", func(t *lab.T) {
		h := Logged(log, Recovered(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { panic("boom") })))
		if p := lab.Panicked(func() { labhttp.Do(h, "GET", "/jobs/7", "") }); p != nil {
			t.Fatalf("The panic %q got out of Recovered.", p)
		}
		t.Equal(lines, []string{"GET /jobs/7 500"}, "the log")
	})
}
