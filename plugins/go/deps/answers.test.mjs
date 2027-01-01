// Other answers to the Go lab's steps (node --test plugins/go/deps/answers.test.mjs):
// valid alternatives that must pass, and likely mistakes that must fail on the
// right check. plugins:verify proves the plugin's own solutions and starters.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { hasPack, startLab, stepFiles } from './run.mjs';

/** The solution with some pieces replaced; each must be there once. */
const change = (...pairs) => (solution) => {
  let s = solution.replace(/\r\n/g, '\n');
  for (const [from, to] of pairs) {
    assert.equal(s.split(from).length, 2, `"${from}" is not in the solution once`);
    s = s.replace(from, () => to);
  }
  return s;
};
const code = (text) => () => text;

/** [step, what it is, the code, true or the label of a check that must be red] */
const ANSWERS = [
  ['types/status-type', 'text constants', code('package jobs\n\ntype Status string\n\nconst (\n\tQueued Status = "queued"\n\tRunning Status = "running"\n\tFinished Status = "finished"\n)\n\nfunc (s Status) String() string {\n\tif s == "" {\n\t\treturn "unknown"\n\t}\n\treturn string(s)\n}\n\nfunc Active(s Status) bool {\n\tswitch s {\n\tcase Queued, Running:\n\t\treturn true\n\t}\n\treturn false\n}\n'), true],
  ['types/status-type', 'the first constant is zero', change(['iota + 1', 'iota']), /none is the zero value/],
  ['slices-maps/pages', 'a copy of each page', change(['items[start:end:end]', 'append([]string(nil), items[start:end]...)']), true],
  ['slices-maps/pages', 'slices.Chunk', code('package shop\n\nimport "slices"\n\nfunc Pages(items []string, size int) [][]string {\n\treturn slices.Collect(slices.Chunk(items, size))\n}\n'), true],
  ['slices-maps/pages', 'only the panic is gone', change(['[start:end:end]', '[start:end]']), /Appending to page 1/],
  ['slices-maps/count-words', 'sort.Slice', code('package tags\n\nimport "sort"\n\nfunc Top(tags []string, n int) []string {\n\tcount := map[string]int{}\n\tvar top []string\n\tfor _, t := range tags {\n\t\tif count[t] == 0 {\n\t\t\ttop = append(top, t)\n\t\t}\n\t\tcount[t]++\n\t}\n\tsort.Slice(top, func(i, j int) bool {\n\t\tif count[top[i]] != count[top[j]] {\n\t\t\treturn count[top[i]] > count[top[j]]\n\t\t}\n\t\treturn top[i] < top[j]\n\t})\n\tif n > len(top) {\n\t\tn = len(top)\n\t}\n\treturn top[:n]\n}\n'), true],
  ['slices-maps/count-words', 'equal counts in any order', change(['cmp.Or(cmp.Compare(count[b], count[a]), cmp.Compare(a, b))', 'cmp.Compare(count[b], count[a])']), /alphabetical order/],
  ['strings/truncate', 'by the byte position of a rune', code('package text\n\nfunc Preview(text string, max int) string {\n\tn := 0\n\tfor i := range text {\n\t\tif n == max {\n\t\t\treturn text[:i] + "…"\n\t\t}\n\t\tn++\n\t}\n\treturn text\n}\n'), true],
  ['functions/close-files', 'a closure in the loop', code('package files\n\ntype File interface {\n\tLines() (int, error)\n\tClose() error\n}\n\nfunc TotalLines(open func(name string) (File, error), names []string) (int, error) {\n\ttotal := 0\n\tfor _, name := range names {\n\t\terr := func() error {\n\t\t\tf, err := open(name)\n\t\t\tif err != nil {\n\t\t\t\treturn err\n\t\t\t}\n\t\t\tdefer f.Close()\n\t\t\tn, err := f.Lines()\n\t\t\ttotal += n\n\t\t\treturn err\n\t\t}()\n\t\tif err != nil {\n\t\t\treturn 0, err\n\t\t}\n\t}\n\treturn total, nil\n}\n'), true],
  ['functions/close-files', 'the defer stays in the loop', change(['	n, err := lines(open, name)\n', '	f, err := open(name)\n\t\tif err != nil {\n\t\t\treturn 0, err\n\t\t}\n\t\tdefer f.Close()\n\t\tn, err := f.Lines()\n']), /Only one file is open/],
  ['structs/cart', 'pointers inside', code('package shop\n\ntype Item struct {\n\tName  string\n\tPrice int\n\tQty   int\n}\n\ntype Cart struct{ items []*Item }\n\nfunc (c *Cart) Add(name string, price, qty int) {\n\tfor _, it := range c.items {\n\t\tif it.Name == name {\n\t\t\tit.Qty += qty\n\t\t\treturn\n\t\t}\n\t}\n\tc.items = append(c.items, &Item{name, price, qty})\n}\n\nfunc (c *Cart) Total() (sum int) {\n\tfor _, it := range c.items {\n\t\tsum += it.Price * it.Qty\n\t}\n\treturn\n}\n\nfunc (c *Cart) Items() []Item {\n\tout := []Item{}\n\tfor _, it := range c.items {\n\t\tout = append(out, *it)\n\t}\n\treturn out\n}\n'), true],
  ['structs/cart', 'the inner slice is handed out', change(['import "slices"\n', ''], ['slices.Clone(c.items)', 'c.items']), /leaves the cart alone/],
  ['interfaces/small-interface', 'an interface with every method', change(['type Mailer interface {\n', 'type Mailer interface {\n\tConnect() error\n']), /fits the checks/],
  ['interfaces/small-interface', 'the last error instead of the first', change(['			if first == nil {\n				first = err\n			}\n', '			first = err\n']), /doesn't stop the others/],
  ['interfaces/typed-nil', 'a declared error variable', code('package forms\n\ntype FieldError struct{ Field, Problem string }\n\nfunc (e *FieldError) Error() string { return e.Field + ": " + e.Problem }\n\ntype Form struct {\n\tName string\n\tAge  int\n}\n\nfunc Validate(f Form) error {\n\tvar problem error\n\tif f.Age < 18 {\n\t\tproblem = &FieldError{"age", "must be 18 or more"}\n\t}\n\tif f.Name == "" {\n\t\tproblem = &FieldError{"name", "is required"}\n\t}\n\treturn problem\n}\n'), true],
  ['errors/wrap', 'an if instead of the switch', change(['	switch {\n	case err == nil:\n		return 200\n	case errors.Is(err, ErrNotFound):\n		return 404\n	default:\n		return 500\n	}', '	if err == nil {\n		return 200\n	}\n	if errors.Is(err, ErrNotFound) {\n		return 404\n	}\n	return 500']), true],
  ['errors/wrap', '%v instead of %w', change(['%d: %w', '%d: %v']), /cause is still inside/],
  ['errors/error-type', 'errors.AsType', change(['	var apiErr *APIError\n	if !errors.As(err, &apiErr) {', '	apiErr, ok := errors.AsType[*APIError](err)\n	if !ok {']), true],
  ['errors/error-type', 'no Unwrap', change(['func (e *APIError) Unwrap() error { return e.Err }', '']), /get the status and the cause out/],
  ['errors/error-type', 'a type assertion', change(['	var apiErr *APIError\n	if !errors.As(err, &apiErr) {', '	apiErr, ok := err.(*APIError)\n	if _ = errors.New; !ok {']), /also when wrapped/],
  ['errors/recover', 'the panic is swallowed', change(['err = fmt.Errorf("job panicked: %v", r)', '_ = r']), /A panic becomes an error/],
  ['generics/map-filter', 'other names, and a plain append', code('package list\n\nfunc Map[In, Out any](items []In, f func(In) Out) (out []Out) {\n\tfor i := range items {\n\t\tout = append(out, f(items[i]))\n\t}\n\treturn\n}\n\nfunc GroupBy[K comparable, V any](items []V, key func(V) K) map[K][]V {\n\tm := make(map[K][]V)\n\tfor _, v := range items {\n\t\tm[key(v)] = append(m[key(v)], v)\n\t}\n\treturn m\n}\n'), true],
  ['generics/sum', 'the largest value starts at zero', change(['	best = items[0]\n	top := value(best)\n	for _, item := range items[1:] {', '	var top V\n	for _, item := range items {']), /negative value/],
  ['goroutines/fetch-all', 'Add and Done, and a channel of results', code('package fetch\n\nimport "sync"\n\nfunc FetchAll(fetch func(url string) (string, error), urls []string) ([]string, error) {\n\ttype result struct {\n\t\ti    int\n\t\ttext string\n\t\terr  error\n\t}\n\tch := make(chan result)\n\tvar wg sync.WaitGroup\n\tfor i, u := range urls {\n\t\twg.Add(1)\n\t\tgo func() {\n\t\t\tdefer wg.Done()\n\t\t\ttext, err := fetch(u)\n\t\t\tch <- result{i, text, err}\n\t\t}()\n\t}\n\tgo func() {\n\t\twg.Wait()\n\t\tclose(ch)\n\t}()\n\ttexts := make([]string, len(urls))\n\tvar first error\n\tfor r := range ch {\n\t\ttexts[r.i] = r.text\n\t\tif r.err != nil && first == nil {\n\t\t\tfirst = r.err\n\t\t}\n\t}\n\tif first != nil {\n\t\treturn nil, first\n\t}\n\treturn texts, nil\n}\n'), true],
  ['goroutines/fetch-all', 'append from every goroutine', code('package fetch\n\nimport "sync"\n\nfunc FetchAll(fetch func(url string) (string, error), urls []string) ([]string, error) {\n\tvar texts []string\n\tvar wg sync.WaitGroup\n\tfor _, u := range urls {\n\t\twg.Go(func() {\n\t\t\ttext, _ := fetch(u)\n\t\t\ttexts = append(texts, text)\n\t\t})\n\t}\n\twg.Wait()\n\treturn texts, nil\n}\n'), /in the order of the urls/],
  ['goroutines/pipeline', 'the channel is never closed', change(['		defer close(out)\n		for line := range in {', '		for line := range in {']), /Both stages together/],
  ['goroutines/fastest', 'an unbuffered channel', change(['make(chan answer, len(servers))', 'make(chan answer)']), /The fastest answer/],
  ['goroutines/fastest', 'a new timer in every round', change(['	late := time.After(timeout)\n', ''], ['case <-late:', 'case <-time.After(timeout):']), /counted from the start/],
  ['goroutines/fastest', 'the losers give up through a done channel', code('package race\n\nimport (\n\t"errors"\n\t"time"\n)\n\nvar (\n\tErrTimeout   = errors.New("no answer in time")\n\tErrAllFailed = errors.New("all servers failed")\n)\n\nfunc Fastest(servers []string, ask func(server string) (string, error), timeout time.Duration) (string, error) {\n\tgood, bad, done := make(chan string), make(chan error), make(chan struct{})\n\tdefer close(done)\n\tfor _, s := range servers {\n\t\tgo func() {\n\t\t\ttext, err := ask(s)\n\t\t\tif err != nil {\n\t\t\t\tselect {\n\t\t\t\tcase bad <- err:\n\t\t\t\tcase <-done:\n\t\t\t\t}\n\t\t\t\treturn\n\t\t\t}\n\t\t\tselect {\n\t\t\tcase good <- text:\n\t\t\tcase <-done:\n\t\t\t}\n\t\t}()\n\t}\n\ttimer := time.NewTimer(timeout)\n\tdefer timer.Stop()\n\tfor failed := 0; failed < len(servers); {\n\t\tselect {\n\t\tcase text := <-good:\n\t\t\treturn text, nil\n\t\tcase <-bad:\n\t\t\tfailed++\n\t\tcase <-timer.C:\n\t\t\treturn "", ErrTimeout\n\t\t}\n\t}\n\treturn "", ErrAllFailed\n}\n'), true],
  ['sync/page-views', 'an RWMutex', change(['mu    sync.Mutex', 'mu    sync.RWMutex'], ['	v.mu.Lock()\n	defer v.mu.Unlock()\n	return v.count[page]', '	v.mu.RLock()\n	defer v.mu.RUnlock()\n	return v.count[page]']), true],
  ['sync/page-views', 'reads without the lock', change(['	v.mu.Lock()\n	defer v.mu.Unlock()\n	return v.count[page]', '	return v.count[page]']), /Reading while others write/],
  ['sync/page-views', 'the snapshot is the inner map', change(['	"maps"\n', ''], ['maps.Clone(v.count)', 'v.count']), /snapshot is the caller's own/],
  ['sync/worker-pool', 'a semaphore', code('package pool\n\nimport "sync"\n\nfunc Process(items []string, workers int, work func(item string) int) []int {\n\tresults := make([]int, len(items))\n\tsem := make(chan struct{}, workers)\n\tvar wg sync.WaitGroup\n\tfor i, item := range items {\n\t\tsem <- struct{}{}\n\t\twg.Add(1)\n\t\tgo func() {\n\t\t\tdefer wg.Done()\n\t\t\tdefer func() { <-sem }()\n\t\t\tresults[i] = work(item)\n\t\t}()\n\t}\n\twg.Wait()\n\treturn results\n}\n'), true],
  ['sync/worker-pool', 'the jobs channel is never closed', change(['	close(jobs)\n', '']), /order of the items/],
  ['sync/worker-pool', 'groups that wait for their slowest', code('package pool\n\nimport "sync"\n\nfunc Process(items []string, workers int, work func(item string) int) []int {\n\tresults := make([]int, len(items))\n\tfor start := 0; start < len(items); start += workers {\n\t\tvar wg sync.WaitGroup\n\t\tfor i := start; i < min(start+workers, len(items)); i++ {\n\t\t\twg.Go(func() { results[i] = work(items[i]) })\n\t\t}\n\t\twg.Wait()\n\t}\n\treturn results\n}\n'), /stay busy/],
  ['sync/load-once', 'an entry with its own Once', code('package cache\n\nimport "sync"\n\ntype entry struct {\n\tonce sync.Once\n\tv    string\n\terr  error\n}\n\ntype Cache struct {\n\tload func(string) (string, error)\n\tmu   sync.Mutex\n\tm    map[string]*entry\n}\n\nfunc New(load func(key string) (string, error)) *Cache {\n\treturn &Cache{load: load, m: map[string]*entry{}}\n}\n\nfunc (c *Cache) Get(key string) (string, error) {\n\tc.mu.Lock()\n\te := c.m[key]\n\tif e == nil {\n\t\te = &entry{}\n\t\tc.m[key] = e\n\t}\n\tc.mu.Unlock()\n\te.once.Do(func() { e.v, e.err = c.load(key) })\n\treturn e.v, e.err\n}\n'), true],
  ['context/poll', 'a ticker', code('package jobs\n\nimport (\n\t"context"\n\t"time"\n)\n\nfunc Poll(ctx context.Context, every time.Duration, check func(ctx context.Context) (bool, error)) error {\n\ttick := time.NewTicker(every)\n\tdefer tick.Stop()\n\tfor {\n\t\tif done, err := check(ctx); done || err != nil {\n\t\t\treturn err\n\t\t}\n\t\tselect {\n\t\tcase <-tick.C:\n\t\tcase <-ctx.Done():\n\t\t\treturn ctx.Err()\n\t\t}\n\t}\n}\n'), true],
  ['context/poll', 'ctx is only looked at between the pauses', change(['		select {\n		case <-ctx.Done():\n			return ctx.Err()\n		case <-time.After(every):\n		}', '		if ctx.Err() != nil {\n			return ctx.Err()\n		}\n		time.Sleep(every)']), /in the middle of a pause/],
  ['context/dashboard', 'a WaitGroup, and the first error kept', code('package dashboard\n\nimport (\n\t"context"\n\t"sync"\n\t"time"\n)\n\nconst newsLimit = 300 * time.Millisecond\n\ntype API interface {\n\tUser(ctx context.Context, id int) (string, error)\n\tOrders(ctx context.Context, id int) (int, error)\n\tNews(ctx context.Context) ([]string, error)\n}\n\ntype Page struct {\n\tUser   string\n\tOrders int\n\tNews   []string\n}\n\nfunc Load(ctx context.Context, api API, id int) (*Page, error) {\n\tctx, cancel := context.WithCancel(ctx)\n\tdefer cancel()\n\tvar (\n\t\tpage  Page\n\t\twg    sync.WaitGroup\n\t\tonce  sync.Once\n\t\tfirst error\n\t)\n\tfail := func(err error) {\n\t\tif err != nil {\n\t\t\tonce.Do(func() { first = err; cancel() })\n\t\t}\n\t}\n\twg.Go(func() { u, err := api.User(ctx, id); page.User = u; fail(err) })\n\twg.Go(func() { n, err := api.Orders(ctx, id); page.Orders = n; fail(err) })\n\twg.Go(func() {\n\t\tctx, cancel := context.WithTimeout(ctx, newsLimit)\n\t\tdefer cancel()\n\t\tif news, err := api.News(ctx); err == nil {\n\t\t\tpage.News = news\n\t\t}\n\t})\n\twg.Wait()\n\tif first != nil {\n\t\treturn nil, first\n\t}\n\treturn &page, nil\n}\n'), true],
  ['context/dashboard', 'the cancel function is thrown away', change(['		ctx, cancel := context.WithTimeout(ctx, newsLimit)\n		defer cancel()\n', '		ctx, _ := context.WithTimeout(ctx, newsLimit)\n']), /go vet finds nothing/],
  ['context/dashboard', 'nobody is cancelled', change(['	ctx, cancel := context.WithCancel(ctx)\n	defer cancel() // stops the other calls when one of them fails\n', '']), /the rest is cancelled/],
  ['http/get-job', 'json.Marshal, and a switch', change(['		w.Header().Set("Content-Type", "application/json")\n		json.NewEncoder(w).Encode(job)', '		b, err := json.Marshal(job)\n		if err != nil {\n			http.Error(w, "internal error", 500)\n			return\n		}\n		w.Header().Set("Content-Type", "application/json; charset=utf-8")\n		w.Write(b)']), true],
  ['http/get-job', 'a missing return after 404', change(['			http.Error(w, "no such job", http.StatusNotFound)\n			return\n', '			http.Error(w, "no such job", http.StatusNotFound)\n']), /404 for a job/],
  ['http/create-job', 'read all, then unmarshal, without the check of unknown keys', change(['		dec.DisallowUnknownFields()\n', '']), /an unknown key/],
  ['http/create-job', 'the header after the status', change(['		w.Header().Set("Location", fmt.Sprintf("/jobs/%d", save(in)))\n		w.WriteHeader(http.StatusCreated)', '		id := save(in)\n		w.WriteHeader(http.StatusCreated)\n		w.Header().Set("Location", fmt.Sprintf("/jobs/%d", id))']), /201 with its address/],
  ['http/create-job', 'a salary of 0 passes as not given', change(['*in.Salary <= 0', '*in.Salary < 0']), /422: wrong values/],
  ['http/middleware', 'the status starts at 0', change([', status: http.StatusOK}', '}']), /No status set means 200/],
  ['http/middleware', 'the log line in a defer', change(['		next.ServeHTTP(rec, r)\n		log(fmt.Sprintf("%s %s %d", r.Method, r.URL.Path, rec.status))', '		defer func() { log(fmt.Sprintf("%s %s %d", r.Method, r.URL.Path, rec.status)) }()\n		next.ServeHTTP(rec, r)']), true],
  ['memory/fewer-allocations', 'a builder with room, and AppendInt', code('package report\n\nimport (\n\t"strconv"\n\t"strings"\n)\n\ntype Row struct {\n\tName   string\n\tAmount int\n}\n\nfunc CSV(rows []Row) string {\n\tvar b strings.Builder\n\tb.Grow(len(rows) * 16)\n\tvar num [20]byte\n\tfor _, r := range rows {\n\t\tb.WriteString(r.Name)\n\t\tb.WriteByte(\',\')\n\t\tb.Write(strconv.AppendInt(num[:0], int64(r.Amount), 10))\n\t\tb.WriteByte(\'\\n\')\n\t}\n\treturn b.String()\n}\n'), true],
  ['memory/fewer-allocations', 'a builder with Fprintf', code('package report\n\nimport (\n\t"fmt"\n\t"strings"\n)\n\ntype Row struct {\n\tName   string\n\tAmount int\n}\n\nfunc CSV(rows []Row) string {\n\tvar b strings.Builder\n\tfor _, r := range rows {\n\t\tfmt.Fprintf(&b, "%s,%d\\n", r.Name, r.Amount)\n\t}\n\treturn b.String()\n}\n'), /Below 50 allocations/],
  ['project/pool', 'no limit per job', change(['context.WithTimeout(context.Background(), p.limit)', 'context.WithCancel(context.Background())']), /takes too long fails/],
  ['project/pool', 'Submit waits', change(['	default:\n		return ErrBusy\n', '']), /A full queue/],
  ['project/close', 'the second Close closes again', change(['	if !p.closed {\n		p.closed = true\n		close(p.jobs)\n	}', '	p.closed = true\n	close(p.jobs)']), /second Close/],
  ['project/close', 'it returns without waiting for the cancelled jobs', change(['		p.stop()\n		<-done\n', '		p.stop()\n']), /The time is up/],
  ['project/service', 'the grace period starts from the context that is over', change(['context.WithTimeout(context.Background(), grace)', 'context.WithTimeout(ctx, grace)']), /a running request finishes/],
  ['project/service', 'the queue first', change(['errors.Join(srv.Shutdown(stopping), q.Close(stopping))', 'errors.Join(q.Close(stopping), srv.Shutdown(stopping))']), /then the queue is closed/],
  ['project/pool-tests', 'without the test for the full queue', change(['func TestBusy(', 'func testBusy(']), /Submit waits when the queue is full/],
];

describe('other answers', { skip: hasPack ? false : 'the pack is not here (build-packs.mjs go --install)' }, () => {
  let lab;
  before(async () => {
    lab = await startLab();
  });
  after(() => lab?.stop());
  for (const [step, name, make, want] of ANSWERS)
    it(`${step}: ${name} ${want === true ? 'passes' : 'fails'}`, async () => {
      const { extra, solution } = stepFiles(step);
      const r = await lab.check(extra, make(solution));
      const red = r.checks.filter((c) => !c.ok);
      const shown = JSON.stringify(red, null, 1);
      if (want === true) assert.equal(r.passed, true, shown);
      else assert.ok(red.some((c) => want.test(c.label)), `red: ${shown || 'nothing'}`);
    });
});
