package fetch

// FetchAll gets all pages and returns their texts in the order of the urls.
func FetchAll(fetch func(url string) (string, error), urls []string) ([]string, error) {
	var texts []string
	for _, url := range urls {
		text, err := fetch(url)
		if err != nil {
			return nil, err
		}
		texts = append(texts, text)
	}
	return texts, nil
}
