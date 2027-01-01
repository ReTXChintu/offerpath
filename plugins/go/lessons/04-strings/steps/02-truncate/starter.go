package text

// Preview gives the first max characters of a text, with "…" when it was cut.
func Preview(text string, max int) string {
	if len(text) < max {
		return text
	}
	return text[:max] + "…"
}
