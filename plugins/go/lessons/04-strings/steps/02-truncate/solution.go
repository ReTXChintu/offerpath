package text

// Preview gives the first max runes of a text, with "…" when it was cut.
func Preview(text string, max int) string {
	runes := []rune(text)
	if len(runes) <= max {
		return text
	}
	return string(runes[:max]) + "…"
}
