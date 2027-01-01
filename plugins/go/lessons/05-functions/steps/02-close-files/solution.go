package files

// File is an open file.
type File interface {
	Lines() (int, error)
	Close() error
}

// TotalLines adds up the lines of all named files.
func TotalLines(open func(name string) (File, error), names []string) (int, error) {
	total := 0
	for _, name := range names {
		n, err := lines(open, name)
		if err != nil {
			return 0, err
		}
		total += n
	}
	return total, nil
}

// lines counts the lines of one file, which is closed when it returns.
func lines(open func(name string) (File, error), name string) (int, error) {
	f, err := open(name)
	if err != nil {
		return 0, err
	}
	defer f.Close()
	return f.Lines()
}
