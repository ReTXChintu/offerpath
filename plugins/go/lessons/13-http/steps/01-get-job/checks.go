package api

import (
	"encoding/json"
	"lab"
	"labhttp"
	"strings"
)

func Checks() {
	h := func() *labJobs {
		return &labJobs{1: {ID: 1, Title: "Go developer", City: "Pune", Notes: "salary up to 30"}, 2: {ID: 2, Title: "Remote role", Notes: "x"}}
	}
	decode := func(t *lab.T, body string) map[string]any {
		var got map[string]any
		if err := json.Unmarshal([]byte(body), &got); err != nil {
			t.Fatalf("The body is not JSON: %q", body)
		}
		return got
	}
	lab.Check("GET /jobs/1: 200 and the job as JSON", func(t *lab.T) {
		res := labhttp.Do(NewHandler(h().find), "GET", "/jobs/1", "")
		t.Equal(res.Code, 200, "the status")
		t.Equal(decode(t, res.Body.String()), map[string]any{"id": 1.0, "title": "Go developer", "city": "Pune"}, "the JSON")
		t.Ok(strings.HasPrefix(res.Result().Header.Get("Content-Type"), "application/json"), "Content-Type is %q.", res.Result().Header.Get("Content-Type"))
	})
	lab.Check("No city: no key city", func(t *lab.T) {
		res := labhttp.Do(NewHandler(h().find), "GET", "/jobs/2", "")
		t.Equal(decode(t, res.Body.String()), map[string]any{"id": 2.0, "title": "Remote role"}, "the JSON of job 2")
	})
	lab.Check("404 for a job that doesn't exist", func(t *lab.T) {
		res := labhttp.Do(NewHandler(h().find), "GET", "/jobs/99", "")
		t.Equal(res.Code, 404, "the status of GET /jobs/99")
		t.Ok(!strings.Contains(res.Body.String(), `"title"`), "The 404 is followed by a job in the body: is a return missing? %q", res.Body.String())
	})
	lab.Check("400 when the id is no number, without a search", func(t *lab.T) {
		calls := 0
		res := labhttp.Do(NewHandler(func(int) (Job, bool) { calls++; return Job{}, true }), "GET", "/jobs/abc", "")
		t.Equal(res.Code, 400, "the status of GET /jobs/abc")
		t.Equal(calls, 0, "calls of find")
	})
	lab.Check("Another method gets 405", func(t *lab.T) {
		res := labhttp.Do(NewHandler(h().find), "DELETE", "/jobs/1", "")
		t.Equal(res.Code, 405, "the status of DELETE /jobs/1")
	})
}

type labJobs map[int]Job

func (j *labJobs) find(id int) (Job, bool) { job, ok := (*j)[id]; return job, ok }
