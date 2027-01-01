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
//
// Every program links this package, so it stays small: no encoding/json, no
// regexp, no testing, no net/http (a small program links and starts faster).
// Package labtest runs tests and benchmarks, package labhttp serves HTTP.
package lab

import (
	"fmt"
	"internal/race"
	"internal/synctest"
	"io"
	"os"
	"reflect"
	"runtime"
	"runtime/debug"
	"runtime/metrics"
	"strconv"
	"strings"
	"sync"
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
	OK, Stopped, Race            bool
	Message, Expected, Got, Info string
}

func (r result) json() string {
	var b strings.Builder
	fmt.Fprintf(&b, `{"ok":%t,"stopped":%t,"race":%t`, r.OK, r.Stopped, r.Race)
	for _, f := range [][2]string{{"message", r.Message}, {"info", r.Info}} {
		if f[1] != "" {
			b.WriteString(`,"` + f[0] + `":` + quote(f[1]))
		}
	}
	if r.Expected != "" || r.Got != "" {
		b.WriteString(`,"expected":` + quote(r.Expected) + `,"got":` + quote(r.Got))
	}
	return b.String() + "}"
}

// quote writes a JSON string.
func quote(s string) string {
	var b strings.Builder
	b.WriteByte('"')
	for _, r := range s {
		switch {
		case r == '"' || r == '\\':
			b.WriteByte('\\')
			b.WriteRune(r)
		case r < 0x20:
			fmt.Fprintf(&b, "\\u%04x", r)
		default:
			b.WriteRune(r)
		}
	}
	b.WriteByte('"')
	return b.String()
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

// PassIfCrashed makes the check pass if the program crashes from here on.
func (t *T) PassIfCrashed() { emit("end", result{OK: true}.json()) }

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

// packagePrefix is the learner's own package name and a dot, left out of the values shown.
var packagePrefix = "step."

// withoutPrefix drops the learner's package name where a type name starts: step.Item → Item.
func withoutPrefix(s string) string {
	var b strings.Builder
	for {
		i := strings.Index(s, packagePrefix)
		if i < 0 {
			return b.String() + s
		}
		b.WriteString(s[:i])
		if i > 0 && isWord(s[i-1]) {
			b.WriteString(packagePrefix)
		}
		s = s[i+len(packagePrefix):]
	}
}

func isWord(c byte) bool {
	return c == '_' || c == '.' || c >= '0' && c <= '9' || c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z'
}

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
	case []time.Duration:
		return fmt.Sprint(x)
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
	return cut(withoutPrefix(strings.ReplaceAll(s, "interface {}", "any")), 600)
}

func cut(s string, max int) string {
	if len(s) <= max {
		return s
	}
	return s[:max] + "…"
}

// ------------------------------------------------------------ helpers for checks

// Output is what f prints to os.Stdout. It still shows in the output panel.
func Output(f func()) string {
	s := Capture(f)
	fmt.Print(s)
	return s
}

// Capture is what f prints to os.Stdout, which then shows nowhere.
func Capture(f func()) string {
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
	return <-text
}

// Panicked runs f and returns what it panicked with, or nil.
func Panicked(f func()) (value any) {
	defer func() { value = recover() }()
	f()
	return nil
}

// Bubble runs f on virtual time (testing/synctest): sleeps, timers and
// deadlines take no real time. It fails the check when every goroutine of the
// bubble is blocked for good, also when f is over but left goroutines behind.
func (t *T) Bubble(f func()) {
	var crash any
	var stack []byte
	defer func() {
		r := recover()
		if r == nil {
			return
		}
		if crash != nil {
			// The panic is the story; the goroutines it left behind are only its result.
			t.fail(result{Message: panicMessage(crash, stack)})
			runtime.Goexit()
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

// ------------------------------------------------------------ where goroutines are

// Where is the learner's line of a file:line in a stack trace, or "".
func place(line string) string {
	line = strings.TrimSpace(line)
	at, _, _ := strings.Cut(line, " +0x")
	i := strings.LastIndexByte(at, ':')
	if i < 0 {
		return ""
	}
	file, n := strings.TrimPrefix(strings.ReplaceAll(at[:i], `\`, "/"), "step/"), at[i+1:]
	for _, f := range files {
		if file == f {
			if len(files) == 1 {
				return "your code, line " + n
			}
			return f + ", line " + n
		}
	}
	return ""
}

// funcName is F for a trace's "step/cart.F(0x1)" and (*Cart).Add for "cart.(*Cart).Add(...)".
func funcName(call string) string {
	call = call[strings.LastIndexByte(call, '/')+1:]
	_, name, _ := strings.Cut(call, ".")
	if i := strings.LastIndexByte(name, '('); i > 0 {
		name = name[:i]
	}
	return name
}

// firstPlace is the topmost line of the learner's in one goroutine's trace.
func firstPlace(trace string) string {
	call := ""
	for _, l := range strings.Split(trace, "\n") {
		if strings.HasPrefix(l, "created by ") {
			break
		}
		if p := place(l); p != "" {
			// A loop's jump has no line of its own, and the trace may say 1,
			// where no code can be: then the function is the better answer.
			if before, ok := strings.CutSuffix(p, ", line 1"); ok {
				if name := funcName(call); name != "" {
					return before + ", in " + name
				}
			}
			return p
		}
		call = strings.TrimSpace(l)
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

// state is what the header of a goroutine's trace has in brackets: "goroutine 7 [chan receive]:".
func state(header string) string {
	_, s, ok := strings.Cut(header, "[")
	if !ok || !strings.HasPrefix(header, "goroutine ") {
		return ""
	}
	return strings.TrimSuffix(s, "]:")
}

// describe says what the learner's goroutines are doing. bubble: only those of a synctest bubble.
// A busy loop can be caught on its jump, which has no line of its own; then it looks again,
// and keeps the function's name when the loop has no other instruction.
func describe(bubble bool) string {
	said := describeOnce(bubble)
	// Not in a bubble: its clock is the virtual one, and nothing in it is running then.
	for i := 0; !bubble && i < 20 && strings.Contains(said, ", in "); i++ {
		time.Sleep(time.Millisecond)
		said = describeOnce(bubble)
	}
	return said
}

func describeOnce(bubble bool) string {
	buf := make([]byte, 1<<20)
	buf = buf[:runtime.Stack(buf, true)]
	seen := map[string]int{}
	var order []string
	for _, g := range strings.Split(string(buf), "\n\n") {
		head, trace, _ := strings.Cut(g, "\n")
		doing := state(head)
		if doing == "" || bubble && !strings.Contains(doing, "synctest bubble") {
			continue
		}
		p := firstPlace(trace)
		if p == "" {
			continue
		}
		words := "is waiting (" + doing + ")"
		for _, w := range waits {
			if strings.HasPrefix(doing, w.state) {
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

func emit(event, json string) {
	fmt.Fprintf(stdout, "\n%s%s%s\n", mark, event, json)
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
		emit("end", r.json())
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
	packagePrefix = packageName + "."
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
			labels[i] = quote(c.label)
		}
		emit("plan", "["+strings.Join(labels, ",")+"]")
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
