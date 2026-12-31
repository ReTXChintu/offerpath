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
		f, err := open(name)
		if err != nil {
			return 0, err
		}
		n, err := f.Lines()
		if err != nil {
			return 0, err
		}
		defer f.Close()
		total += n
	}
	return total, nil
}
