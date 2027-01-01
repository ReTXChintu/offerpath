package api

import (
	"lab"
	"labhttp"
	"net/http"
	"net/http/httptest"
	"strings"
)

func Checks() {
	post := func(body string) (*httptest.ResponseRecorder, []NewJob) {
		var saved []NewJob
		h := Create(func(j NewJob) int { saved = append(saved, j); return 42 })
		return labhttp.Do(http.HandlerFunc(h), "POST", "/jobs", body, "Content-Type: application/json"), saved
	}
	refused := func(t *lab.T, body string, status int) {
		res, saved := post(body)
		shown := body
		if len(shown) > 60 {
			shown = shown[:60] + "…"
		}
		t.Equal(res.Code, status, "the status for %s", shown)
		t.Equal(len(saved), 0, "jobs saved for %s", shown)
	}
	lab.Check("A good job: 201 with its address", func(t *lab.T) {
		res, saved := post(`{"title": "  Go developer ", "salary": 12}`)
		t.Equal(res.Code, 201, "the status")
		t.Equal(res.Result().Header.Get("Location"), "/jobs/42", "the header Location")
		t.Equal(len(saved), 1, "jobs saved")
		t.Equal(saved[0].Title, "Go developer", "the title that was saved")
		t.Ok(saved[0].Salary != nil && *saved[0].Salary == 12, "The salary that was saved is %s.", lab.Show(saved[0].Salary))
	})
	lab.Check("Without a salary it stays nil", func(t *lab.T) {
		res, saved := post(`{"title": "Go developer"}`)
		t.Equal(res.Code, 201, "the status")
		t.Ok(len(saved) == 1 && saved[0].Salary == nil, "No salary was given, but save got %s.", lab.Show(saved))
	})
	lab.Check("400: no JSON, a wrong type, an unknown key", func(t *lab.T) {
		refused(t, `hello`, 400)
		refused(t, `{"title": 5}`, 400)
		refused(t, `{"titel": "Go developer", "title": "x"}`, 400)
		refused(t, ``, 400)
	})
	lab.Check("422: wrong values", func(t *lab.T) {
		refused(t, `{"title": "   "}`, 422)
		refused(t, `{}`, 422)
		refused(t, `{"title": "Go developer", "salary": 0}`, 422)
		refused(t, `{"title": "Go developer", "salary": -3}`, 422)
	})
	lab.Check("413: too large", func(t *lab.T) {
		refused(t, `{"title": "`+strings.Repeat("x", 5000)+`"}`, 413)
		res, _ := post(`{"title": "` + strings.Repeat("x", 900) + `"}`)
		t.Equal(res.Code, 201, "the status for a body just below the limit")
	})
}
