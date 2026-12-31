// Package labtest runs the learner's tests and measures allocations, for checks.
package labtest

import (
	"flag"
	"lab"
	"strconv"
	"testing"
)

// Allocs is how many heap allocations one call of f makes, on average.
func Allocs(f func()) float64 { return testing.AllocsPerRun(200, f) }

// Tests are the learner's own tests; the harness fills them in.
var Tests []testing.InternalTest

// Run runs the learner's tests and returns whether they passed, and what `go test -v` would print.
func Run() (passed bool, output string) {
	testFlags()
	flag.Set("test.v", "true")
	output = lab.Output(func() {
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
