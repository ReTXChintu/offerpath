package text

import "lab"

func Checks() {
	lab.Check("Plain text is cut, with dots", func(t *lab.T) {
		t.Equal(Preview("Hello, world", 5), "Hello…", `Preview("Hello, world", 5)`)
	})
	lab.Check("Characters of several bytes stay whole", func(t *lab.T) {
		t.Equal(Preview("₹₹₹", 2), "₹₹…", `Preview("₹₹₹", 2)`)
		t.Equal(Preview("नमस्ते दुनिया", 4), "नमस्…", `Preview("नमस्ते दुनिया", 4)`)
		t.Equal(Preview("👍👎👍", 1), "👍…", `Preview("👍👎👍", 1)`)
	})
	lab.Check("Nothing to cut, no dots", func(t *lab.T) {
		t.Equal(Preview("Tea", 5), "Tea", `Preview("Tea", 5)`)
		t.Equal(Preview("Hello", 5), "Hello", `Preview("Hello", 5)`)
		t.Equal(Preview("₹₹₹", 3), "₹₹₹", `Preview("₹₹₹", 3)`)
		t.Equal(Preview("", 3), "", `Preview("", 3)`)
	})
}
