// Package labtest runs the learner's tests and measures allocations, for checks.
package labtest

import (
	"errors"
	"flag"
	"fmt"
	"io"
	"lab"
	"reflect"
	"strconv"
	"strings"
	"testing"
	"time"
)

// Allocs is how many heap allocations one call of f makes, on average.
func Allocs(f func()) float64 { return testing.AllocsPerRun(200, f) }

// Tests are the learner's own tests; the harness fills them in.
var Tests []testing.InternalTest

// Run runs the learner's tests and returns whether they passed, and what `go test -v` would print.
func Run() (passed bool, output string) {
	testFlags()
	flag.Set("test.v", "true")
	output = lab.Capture(func() {
		passed = testing.MainStart(deps{}, Tests, nil, nil, nil).Run() == 0
	})
	return passed, output
}

// MustPass fails the check when the learner's tests fail on the correct code.
func MustPass(t *lab.T) (output string) {
	t.Ok(len(Tests) > 0, "There is no test function: its name starts with Test, and it takes a *testing.T.")
	passed, output := Run()
	fmt.Print(output)
	t.Ok(passed, "Your tests fail, although the code under test is correct:\n%s", failures(output))
	return output
}

// MustCatch runs the tests on the correct code and then on a wrong version of
// it, which `plant` switches on. A test that panics has caught the mistake too.
func MustCatch(t *lab.T, plant func()) {
	if passed, _ := Run(); !passed || len(Tests) == 0 {
		t.Fatalf("This can't be judged yet: the tests must pass on the correct code first.")
	}
	plant()
	t.PassIfCrashed()
	passed, _ := Run()
	t.Ok(!passed, "Your tests still pass with this mistake in the code.")
}

func failures(output string) string {
	var b strings.Builder
	for line := range strings.Lines(output) {
		if !strings.Contains(line, "=== RUN") && !strings.Contains(line, "--- PASS") && strings.TrimSpace(line) != "FAIL" {
			b.WriteString(line)
		}
	}
	return b.String()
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

// deps is what `go test` gives the testing package: here only the matching of names.
type deps struct{}

var errNo = errors.New("not in this lab")

type corpusEntry = struct {
	Parent     string
	Path       string
	Data       []byte
	Values     []any
	Generation int
	IsSeed     bool
}

func (deps) MatchString(pat, str string) (bool, error)   { return true, nil }
func (deps) StartCPUProfile(io.Writer) error             { return errNo }
func (deps) StopCPUProfile()                             {}
func (deps) WriteProfileTo(string, io.Writer, int) error { return errNo }
func (deps) ModulePath() string                          { return "" }
func (deps) ImportPath() string                          { return "" }
func (deps) StartTestLog(io.Writer)                      {}
func (deps) StopTestLog() error                          { return nil }
func (deps) SetPanicOnExit0(bool)                        {}
func (deps) CoordinateFuzzing(time.Duration, int64, time.Duration, int64, int, []corpusEntry, []reflect.Type, string, string) error {
	return errNo
}
func (deps) RunFuzzWorker(func(corpusEntry) error) error                   { return errNo }
func (deps) ReadCorpus(string, []reflect.Type) ([]corpusEntry, error)      { return nil, errNo }
func (deps) CheckCorpus([]any, []reflect.Type) error                       { return nil }
func (deps) ResetCoverage()                                                {}
func (deps) SnapshotCoverage()                                             {}
func (deps) InitRuntimeCoverage() (mode string, tearDown func(string, string) (string, error), snapcov func() float64) {
	return
}
