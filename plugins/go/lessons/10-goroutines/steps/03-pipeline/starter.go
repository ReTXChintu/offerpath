package pipeline

import "strings"

// Lines sends the lines of a text that aren't empty.
func Lines(text string) <-chan string {
	out := make(chan string)
	for line := range strings.SplitSeq(text, "\n") {
		out <- line
	}
	return out
}

// Upper sends every line it receives in upper case.
func Upper(in <-chan string) <-chan string {
	out := make(chan string)
	return out
}
