// Package lab is the Go plugin's check library. A step's checks.go is compiled
// into the learner's own package and registers its checks:
//
//	func Checks() {
//		lab.Check("Adds the prices", func(t *lab.T) {
//			t.Equal(Total([]int{1, 2}), 3, "Total([]int{1, 2})")
//		})
//	}
//
// The harness (harness/index.mjs) starts the program once per check, so a
// crash, a stuck goroutine or a changed package variable never reaches the
// next one. Results go to stdout as JSON after a mark only the harness knows.
package lab

import (
	"encoding/json"
	"flag"
	"fmt"
	"internal/race"
	"internal/synctest"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path"
	"reflect"
	"regexp"
	"runtime"
	"runtime/debug"
	"runtime/metrics"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// memoryLimit is what one check may keep on the heap and in goroutine stacks.
const memoryLimit = 256 << 20

// lateGoroutines is how long (on virtual time) goroutines may go on after a Bubble's function.
const lateGoroutines = 10 * time.Minute

type check struct {
	label string
	limit time.Duration
	body  func(t *T)
}

var (
	checks []check
	// files are the learner's own files, as they appear in a stack trace.
	files  []string
	stdout = os.Stdout
	mark   string
	once   sync.Once
)

// Check registers one check: one line in the result.
func Check(label string, body func(t *T)) { checks = append(checks, check{label: label, body: body}) }

// CheckWithin is Check with a time limit of its own.
func CheckWithin(limit time.Duration, label string, body func(t *T)) {
	checks = append(checks, check{label, limit, body})
}

// T is one running check. A failure ends the check, like testing.T's Fatal.
type T struct {
	mu       sync.Mutex
	failed   bool
	result   result
	cleanups []func()
}

type result struct {
	OK       bool   `json:"ok"`
	Message  string `json:"message,omitempty"`
	Expected string `json:"expected,omitempty"`
	Got      string `json:"got,omitempty"`
	Info     string `json:"info,omitempty"`
	Stopped  bool   `json:"stopped,omitempty"`
	Race     bool   `json:"race,omitempty"`
}

func (t *T) fail(r result) {
	t.mu.Lock()
	if !t.failed {
		t.failed = true
		t.result = r
	}
	t.mu.Unlock()
}

// Fatalf fails the check with a message.
func (t *T) Fatalf(format string, args ...any) {
	t.fail(result{Message: fmt.Sprintf(format, args...)})
	runtime.Goexit()
}

// Failf fails the check but goes on: for goroutines that must not end.
func (t *T) Failf(format string, args ...any) {
	t.fail(result{Message: fmt.Sprintf(format, args...)})
}

// Ok fails the check with the message unless the condition holds.
func (t *T) Ok(condition bool, format string, args ...any) {
	if !condition {
		t.Fatalf(format, args...)
	}
}

// Equal compares deeply. `what` names the value: "Total([]int{1, 2})".
func (t *T) Equal(got, want any, what string, args ...any) {
	if equal(got, want) {
		return
	}
	message := what
	if len(args) > 0 {
		message = fmt.Sprintf(what, args...)
	}
	t.fail(result{Message: message, Expected: Show(want), Got: Show(got)})
	runtime.Goexit()
}

// NoError fails the check when err is not nil.
func (t *T) NoError(err error, what string) {
	if err != nil {
		t.Fatalf("%s gave an error: %v", what, err)
	}
}

// Info adds a note that shows beside a passed check.
func (t *T) Info(format string, args ...any) {
	t.mu.Lock()
	t.result.Info = fmt.Sprintf(format, args...)
	t.mu.Unlock()
}

// Cleanup runs f when the check is over, last one first.
func (t *T) Cleanup(f func()) { t.cleanups = append(t.cleanups, f) }

func (t *T) clean() {
	for len(t.cleanups) > 0 {
		f := t.cleanups[len(t.cleanups)-1]
		t.cleanups = t.cleanups[:len(t.cleanups)-1]
		f()
	}
}

func equal(got, want any) bool {
	if reflect.DeepEqual(got, want) {
		return true
	}
	// An untyped constant in a check is an int or a float64; the learner's value may have another number type.
	g, w := reflect.ValueOf(got), reflect.ValueOf(want)
	if !g.IsValid() || !w.IsValid() || g.Kind() == w.Kind() {
		return false
	}
	if isNumber(g.Kind()) && (w.Kind() == reflect.Int || w.Kind() == reflect.Float64) && w.CanConvert(g.Type()) {
		return w.Convert(g.Type()).Interface() == got && w.Convert(g.Type()).Convert(w.Type()).Interface() == want
	}
	return false
}

func isNumber(k reflect.Kind) bool {
	return k >= reflect.Int && k <= reflect.Float64 && k != reflect.Uintptr
}

// packagePrefix is the learner's own package name, left out of the values shown.
var packagePrefix = regexp.MustCompile(`\bstep\.`)

// Show writes a value the way Go code would, for expected and got.
func Show(v any) string {
	switch x := v.(type) {
	case nil:
		return "nil"
	case error:
		if r := reflect.ValueOf(x); r.Kind() == reflect.Pointer && r.IsNil() {
			return fmt.Sprintf("(%T)(nil)", x)
		}
		return "error: " + x.Error()
	case time.Duration:
		return x.String()
	case time.Time:
		return x.Format(time.RFC3339Nano)
	case string:
		if strings.Contains(x, "\n") && !strings.Contains(x, "`") {
			return "`" + x + "`"
		}
		return strconv.Quote(x)
	case []byte:
		if x == nil {
			return "[]byte(nil)"
		}
		return "[]byte(" + strconv.Quote(string(x)) + ")"
	}
	r := reflect.ValueOf(v)
	if isNumber(r.Kind()) || r.Kind() == reflect.Bool {
		return fmt.Sprintf("%v", v)
	}
	s := fmt.Sprintf("%#v", v)
	return cut(packagePrefix.ReplaceAllString(strings.ReplaceAll(s, "interface {}", "any"), ""), 600)
}

func cut(s string, max int) string {
	if len(s) <= max {
		return s
	}
	return s[:max] + "…"
}

// ------------------------------------------------------------ helpers for checks

// Output is what f prints to os.Stdout.
func Output(f func()) string {
	r, w, err := os.Pipe()
	if err != nil {
		panic(err)
	}
	old := os.Stdout
	os.Stdout = w
	text := make(chan string)
	go func() {
		b, _ := io.ReadAll(r)
		text <- string(b)
	}()
	func() {
		defer func() {
			os.Stdout = old
			w.Close()
		}()
		f()
	}()
	s := <-text
	fmt.Fprint(old, s)
	return s
}

// Panicked runs f and returns what it panicked with, or nil.
func Panicked(f func()) (value any) {
	defer func() { value = recover() }()
	f()
	return nil
}

// Allocs is how many heap allocations one call of f makes, on average.
func Allocs(f func()) float64 { return testing.AllocsPerRun(200, f) }

// Bubble runs f on virtual time (testing/synctest): sleeps, timers and
// deadlines take no real time. It fails the check when every goroutine of the
// bubble is blocked for good, also when f is over but left goroutines behind.
func (t *T) Bubble(f func()) {
	defer func() {
		r := recover()
		if r == nil {
			return
		}
		err, ok := r.(error)
		if !ok || !strings.HasPrefix(err.Error(), "deadlock:") {
			panic(r)
		}
		where := describe(true)
		if strings.Contains(err.Error(), "main bubble goroutine has exited") {
			t.fail(result{Message: "A goroutine is left behind and never ends: a goroutine leak." + where})
		} else {
			t.fail(result{Message: "Deadlock: every goroutine is waiting, so none can ever go on." + where})
		}
		runtime.Goexit()
	}()
	var crash any
	var stack []byte
	synctest.Run(func() {
		defer func() {
			if crash = recover(); crash != nil {
				stack = debug.Stack()
			}
		}()
		f()
		// The bubble's clock stops when this function returns. Whoever still sleeps or waits
		// for a timer gets the time to finish; after that, it is a leak.
		time.Sleep(lateGoroutines)
	})
	if crash != nil {
		t.fail(result{Message: panicMessage(crash, stack)})
	}
	if t.over() {
		runtime.Goexit()
	}
}

func (t *T) over() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.failed
}

// Settle waits until every other goroutine of the bubble is blocked.
func Settle() { synctest.Wait() }

type tb struct {
	testing.TB
	t *T
}

func (b tb) Helper()                           {}
func (b tb) Cleanup(f func())                  { b.t.Cleanup(f) }
func (b tb) Errorf(format string, args ...any) { b.t.Failf(format, args...) }
func (b tb) Logf(format string, args ...any)   {}
func (b tb) Fatalf(format string, args ...any) { b.t.Fatalf(format, args...) }

// Server starts a handler on an in-memory network, which also works in a
// Bubble. Close it before the bubble ends.
func (t *T) Server(handler http.Handler) *httptest.Server {
	return httptest.NewTestServer(tb{t: t}, handler)
}

// Tests are the learner's own tests; the harness fills them in.
var Tests []testing.InternalTest

// RunTests runs the learner's tests and returns whether they passed, and what `go test -v` would print.
func RunTests() (passed bool, output string) {
	testFlags()
	flag.Set("test.v", "true")
	output = Output(func() {
		passed = testing.RunTests(func(pat, str string) (bool, error) { return true, nil }, Tests)
	})
	return passed, output
}

// Bench runs a benchmark for a fixed number of rounds.
func Bench(rounds int, f func(b *testing.B)) testing.BenchmarkResult {
	testFlags()
	flag.Set("test.benchtime", strconv.Itoa(rounds)+"x")
	return testing.Benchmark(f)
}

func testFlags() {
	if flag.Lookup("test.v") == nil {
		testing.Init()
		flag.CommandLine.Parse(nil)
	}
}

// ------------------------------------------------------------ where goroutines are

// Where is the learner's line of a file:line in a stack trace, or "".
func place(line string) string {
	line = strings.TrimSpace(line)
	at, _, _ := strings.Cut(line, " +0x")
	i := strings.LastIndexByte(at, ':')
	if i < 0 {
		return ""
	}
	file, n := at[:i], at[i+1:]
	for _, f := range files {
		if file == f || path.Base(file) == path.Base(f) && strings.HasPrefix(file, "step/") {
			if len(files) == 1 {
				return "your code, line " + n
			}
			return f + ", line " + n
		}
	}
	return ""
}

// firstPlace is the topmost line of the learner's in one goroutine's trace.
func firstPlace(trace string) string {
	for _, l := range strings.Split(trace, "\n") {
		if strings.HasPrefix(l, "created by ") {
			break
		}
		if p := place(l); p != "" {
			return p
		}
	}
	return ""
}

func panicMessage(value any, stack []byte) string {
	text := fmt.Sprintf("%v", value)
	if err, ok := value.(error); ok {
		text = err.Error()
	} else if s, ok := value.(string); ok {
		text = s
	}
	message := "Your code panicked: " + cut(text, 400)
	trace := string(stack)
	// The frames above the panic are the recovering ones.
	if i := strings.LastIndex(trace, "\npanic("); i >= 0 {
		trace = trace[i+1:]
	}
	if p := firstPlace(trace); p != "" {
		message += " (" + p + ")"
	}
	return message
}

var waits = []struct{ state, words string }{
	{"chan receive (nil chan)", "is receiving from a nil channel, which blocks for ever"},
	{"chan send (nil chan)", "is sending on a nil channel, which blocks for ever"},
	{"chan receive", "is waiting to receive from a channel"},
	{"chan send", "is waiting to send on a channel"},
	{"select", "is waiting in a select"},
	{"sync.WaitGroup.Wait", "is waiting for a WaitGroup"},
	{"sync.Mutex.Lock", "is waiting for a Mutex"},
	{"sync.RWMutex", "is waiting for an RWMutex"},
	{"sync.Cond.Wait", "is waiting for a Cond"},
	{"semacquire", "is waiting for a lock or a WaitGroup"},
	{"sleep", "is sleeping"},
	{"IO wait", "is waiting for the network or a file"},
	{"running", "is still running"},
	{"runnable", "is still running"},
}

var header = regexp.MustCompile(`^goroutine \d+ (?:gp=\S+ m=\S+ (?:mp=\S+ )?)?\[(.*)\]:$`)

// describe says what the learner's goroutines are doing. bubble: only those of a synctest bubble.
func describe(bubble bool) string {
	buf := make([]byte, 1<<20)
	buf = buf[:runtime.Stack(buf, true)]
	seen := map[string]int{}
	var order []string
	for _, g := range strings.Split(string(buf), "\n\n") {
		head, trace, _ := strings.Cut(g, "\n")
		m := header.FindStringSubmatch(head)
		if m == nil || bubble && !strings.Contains(m[1], "synctest bubble") {
			continue
		}
		p := firstPlace(trace)
		if p == "" {
			continue
		}
		words := "is waiting (" + m[1] + ")"
		for _, w := range waits {
			if strings.HasPrefix(m[1], w.state) {
				words = w.words
				break
			}
		}
		line := words + " (" + p + ")"
		if seen[line] == 0 {
			order = append(order, line)
		}
		seen[line]++
	}
	var b strings.Builder
	for i, line := range order {
		if i == 4 {
			break
		}
		if n := seen[line]; n > 1 {
			fmt.Fprintf(&b, "\n%d goroutines: each %s.", n, line)
		} else {
			fmt.Fprintf(&b, "\nA goroutine %s.", line)
		}
	}
	return b.String()
}

// ------------------------------------------------------------ one run

func emit(event string, value any) {
	b, _ := json.Marshal(value)
	fmt.Fprintf(stdout, "\n%s%s%s\n", mark, event, b)
}

// finish reports the check's result, once, and ends the program.
func finish(r result) {
	once.Do(func() {
		if n := race.Errors(); n > 0 {
			r.Race = true
			if r.OK {
				r = result{Race: true, Message: "The race detector found a data race: two goroutines use the same memory at the same time, and at least one of them writes."}
			}
		}
		emit("end", r)
		os.Exit(0)
	})
	select {} // another goroutine is reporting
}

// watchMemory stops a check that keeps growing.
func watchMemory() {
	samples := []metrics.Sample{{Name: "/memory/classes/heap/objects:bytes"}, {Name: "/memory/classes/heap/stacks:bytes"}}
	for {
		metrics.Read(samples)
		if samples[0].Value.Uint64()+samples[1].Value.Uint64() > memoryLimit {
			finish(result{Stopped: true, Message: fmt.Sprintf("Your code used more than %d MB of memory and was stopped. Look for a loop that keeps appending, or that keeps starting goroutines.", memoryLimit>>20)})
		}
		time.Sleep(10 * time.Millisecond)
	}
}

// Main runs one check: `<program> <mark> <index> <limit in ms>`. Index 0 also reports the list of checks.
func Main(register func(), packageName string, learnerFiles ...string) {
	files = learnerFiles
	packagePrefix = regexp.MustCompile(`\b` + packageName + `\.`)
	if len(os.Args) != 4 {
		fmt.Fprintln(os.Stderr, "This program is started by Offerpath's Go lab.")
		os.Exit(2)
	}
	mark = os.Args[1]
	index, _ := strconv.Atoi(os.Args[2])
	ms, _ := strconv.Atoi(os.Args[3])
	os.Args = os.Args[:1]
	debug.SetMaxStack(64 << 20)
	register()
	if index == 0 {
		labels := make([]string, len(checks))
		for i, c := range checks {
			labels[i] = c.label
		}
		emit("plan", labels)
	}
	if index >= len(checks) {
		return
	}
	c := checks[index]
	if c.limit == 0 {
		c.limit = time.Duration(ms) * time.Millisecond
	}
	go watchMemory()
	time.AfterFunc(c.limit, func() {
		where := describe(false)
		message := fmt.Sprintf("Stopped after %v.", c.limit)
		if where == "" {
			message += " Is there an endless loop, or a call that never returns?"
		}
		finish(result{Stopped: true, Message: message + where})
	})
	t := &T{}
	done := make(chan struct{})
	go func() {
		returned := false
		defer close(done)
		defer t.clean()
		defer func() {
			if r := recover(); r != nil {
				t.fail(result{Message: panicMessage(r, debug.Stack())})
			} else if !returned && !t.over() {
				t.fail(result{Message: "Your code ended the goroutine of the check (runtime.Goexit)."})
			}
		}()
		c.body(t)
		returned = true
	}()
	<-done
	t.mu.Lock()
	r := t.result
	r.OK = !t.failed
	t.mu.Unlock()
	finish(r)
}
