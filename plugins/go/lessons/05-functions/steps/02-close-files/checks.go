package files

import (
	"errors"
	"lab"
)

var errDisk = errors.New("disk error")

type labDisk struct {
	lines               map[string]int
	open, most, opened int
}

type labFile struct {
	disk   *labDisk
	n      int
	closed bool
}

func (d *labDisk) Open(name string) (File, error) {
	n, ok := d.lines[name]
	if !ok {
		return nil, errors.New("open " + name + ": no such file")
	}
	d.open++
	d.opened++
	d.most = max(d.most, d.open)
	return &labFile{disk: d, n: n}, nil
}

func (f *labFile) Lines() (int, error) {
	if f.closed {
		return 0, errors.New("the file is closed already")
	}
	if f.n < 0 {
		return 0, errDisk
	}
	return f.n, nil
}

func (f *labFile) Close() error {
	if !f.closed {
		f.closed = true
		f.disk.open--
	}
	return nil
}

func Checks() {
	lab.Check("It adds up the lines", func(t *lab.T) {
		d := &labDisk{lines: map[string]int{"a": 2, "b": 3, "c": 5}}
		n, err := TotalLines(d.Open, []string{"a", "b", "c"})
		t.NoError(err, "TotalLines")
		t.Equal(n, 10, "the lines of three files with 2, 3 and 5")
		t.Equal(d.open, 0, "files still open afterwards")
	})
	lab.Check("Only one file is open at a time", func(t *lab.T) {
		d := &labDisk{lines: map[string]int{"a": 1, "b": 1, "c": 1}}
		TotalLines(d.Open, []string{"a", "b", "c", "a", "b"})
		t.Equal(d.most, 1, "the most files open at the same time")
	})
	lab.Check("A file whose Lines fails is closed too", func(t *lab.T) {
		d := &labDisk{lines: map[string]int{"a": 1, "bad": -1, "c": 1}}
		n, err := TotalLines(d.Open, []string{"a", "bad", "c"})
		t.Ok(errors.Is(err, errDisk), "Lines failed with %q, but TotalLines returned the error %v.", errDisk, err)
		t.Equal(n, 0, "the number returned with the error")
		t.Equal(d.open, 0, "files still open after the error")
		t.Equal(d.opened, 2, "files opened: it stops at the first error")
	})
	lab.Check("A missing file is an error, and nothing stays open", func(t *lab.T) {
		d := &labDisk{lines: map[string]int{"a": 1}}
		_, err := TotalLines(d.Open, []string{"a", "missing"})
		t.Ok(err != nil, "The second file does not exist, but TotalLines returned no error.")
		t.Equal(d.open, 0, "files still open after the error")
	})
}
