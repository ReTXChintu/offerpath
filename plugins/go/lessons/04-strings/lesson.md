---
id: strings
title: Strings, bytes and runes
order: 4
minutes: 13
interviewWeight: 2
topics: [go, golang, strings, utf-8, runes]
---

## step bytes-and-runes
title: How long is "नमस्ते"?
kind: predict
minutes: 6
answer: 2

### concept
A JavaScript string is a list of UTF-16 units. A Go string is an unchangeable list of **bytes**, normally holding UTF-8 text.

- `len(s)` is the number of **bytes**.
- `s[i]` is a **byte** (`uint8`), not a character.
- A **rune** is one Unicode code point, an `int32`. `'é'` in single quotes is a rune, so a number.
- `for i, r := range s` walks over the **runes**; `i` is the byte position where each one starts.
- `[]rune(s)` and `[]byte(s)` make copies you can change; `string(runes)` goes back.
- `utf8.RuneCountInString(s)` counts runes.

In UTF-8, plain English letters take 1 byte, `é` and `₹` take 2 and 3, Hindi letters 3, most emoji 4.

One more trap: `string(65)` is `"A"`, not `"65"`. Numbers become text with `strconv.Itoa(65)` or `fmt.Sprint(65)`, and `strconv.Atoi("65")` goes the other way and returns an error for bad input.

A rune is still not always what a person calls a character: a flag or an accented letter can be several runes. For that you need a library.

### interview
A Go string is a read-only sequence of bytes, usually UTF-8. len counts bytes and indexing gives bytes; ranging gives runes, which are code points. So to cut or count text for people I work with runes, and I never slice a string at an arbitrary byte, because that can cut a character in half.

### task
What does this print?

```go
s := "né!"
fmt.Println(len(s), s[1] == 'é')
for i, r := range s {
	fmt.Print(i, string(r), " ")
}
```

### choices
1. `3 true` and then `0n 1é 2! `
2. `4 true` and then `0n 1é 2! `
3. `4 false` and then `0n 1é 3! `
4. `4 false` and then `0n 1Ã 2© 3! `

### why
`é` takes two bytes in UTF-8, so the length is 4, and `s[1]` is only the first of those two bytes. `range` decodes whole runes: they start at the bytes 0, 1 and **3**. The last choice is what you get when you walk over the bytes and turn each into a string.

## step truncate
title: Cut text without breaking it
kind: code
lang: go
check: lib
minutes: 7

### concept
Building strings: `a + b` makes a new string each time, which is fine for a few parts. In a loop, use a **`strings.Builder`**: it collects bytes in one buffer that grows.

```go
var b strings.Builder
for _, name := range names {
	b.WriteString(name)
}
return b.String()
```

Package `strings` has what `String.prototype` has: `Split`, `Join`, `Contains`, `HasPrefix`, `TrimSpace`, `ReplaceAll`, `ToLower`, `Fields` (split at any white space) and `Cut(s, "=")`, which splits once and tells you whether it found the separator.

They are functions, not methods: `strings.ToUpper(s)`, because the built-in type `string` has no methods.

### interview
For concatenation in a loop I use strings.Builder, because every plus copies the whole string so far. For cutting text to a length I convert to runes, or walk with range and remember the byte position, which avoids the copy.

### task
`Preview(text, max)` shortens a text for a list. It cuts at bytes, so `Preview("₹₹₹", 2)` gives broken characters, and it adds the dots also when nothing was cut.

Fix it: at most `max` **runes** of the text; when something was cut, follow them with `…`, which doesn't count. Shorter text comes back as it is.

### hints
1. The built-in length counts bytes. Count and cut in runes instead: a string can be converted to a slice of them and back.
2. Decide first whether there is anything to cut.
3. Without a conversion it works too: ranging over the text gives the byte position where each rune starts. The position of rune number max is where to cut.
