package pipeline

import "strings"

// Lines sends the lines of a text that aren't empty.
func Lines(text string) <-chan string {
	out := make(chan string)
	go func() {
		defer close(out)
		for line := range strings.SplitSeq(text, "\n") {
			if line = strings.TrimSpace(line); line != "" {
				out <- line
			}
		}
	}()
	return out
}

// Upper sends every line it receives in upper case.
func Upper(in <-chan string) <-chan string {
	out := make(chan string)
	go func() {
		defer close(out)
		for line := range in {
			out <- strings.ToUpper(line)
		}
	}()
	return out
}
