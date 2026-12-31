---
id: tables
title: Tables with real headers
order: 4
minutes: 9
interviewWeight: 2
topics: [html, tables, accessibility]
---

## step headers
title: Header cells, scope and a caption
kind: code
lang: html
check: script
minutes: 6

### concept
A sighted user reads a table by looking up the column and across the row. A screen reader user hears one cell at a time, so the browser must know **which cells are headers** and **which cells they describe**. Then, on the cell "24 LPA", the screen reader says "Senior, Salary, 24 LPA".

```html
<table>
  <caption>Salary by level</caption>
  <thead>
    <tr> <th scope="col">Level</th> <th scope="col">Salary</th> </tr>
  </thead>
  <tbody>
    <tr> <th scope="row">Senior</th> <td>24 LPA</td> </tr>
  </tbody>
</table>
```

- **`<th>`** is a header cell, **`<td>`** a data cell. A bold `<td>` is still a data cell.
- **`scope="col"`** says the header is for its column, **`scope="row"`** for its row. The first cell of each data row is usually a row header.
- **`<caption>`** is the table's name. It is the first child of `<table>`, and a screen reader says it when the user enters the table or lists the tables on the page.
- **`<thead>`, `<tbody>`, `<tfoot>`** group rows. They also let a printed table repeat its head on every page.

Tables are for **data with rows and columns**. Never use one to lay out a page: that is what CSS grid and flexbox are for.

### interview
In a data table I mark header cells with th and say with scope whether each one heads a column or a row, so a screen reader can announce the headers with every cell. The caption gives the table its name. I group rows with thead and tbody, and I never use tables for layout.

### task
This salary table is built from `<td>` cells with bold text, and its title is a paragraph above it. Give it real structure:

- the title becomes the table's caption;
- the first row moves into a `<thead>`, the three data rows into a `<tbody>`;
- the three cells of the first row become column headers;
- the first cell of each data row (Junior, Mid, Senior) becomes a row header.

Remove the `<b>` elements: header cells are bold by themselves.

### hints
1. The caption is the first thing inside the table element, before any row.
2. A header cell is a different element from a data cell. Each one also needs to say which way it points: down its column, or along its row.
3. Count your header cells at the end: three for the columns and three for the rows.

## step when-table
title: Table or not?
kind: predict
answer: 2
minutes: 3

### concept
The question to ask is: **does the content have two dimensions?** If every row has the same columns and you could sort or compare by a column, it is tabular data. If you only want things side by side, that is layout, and layout belongs to CSS.

A layout table breaks on small screens, makes a screen reader announce "table, 3 columns, 1 row" before a logo, and reads its cells in source order, which is often not the order they make sense in.

### task
Which of these should be marked up as a `<table>`?

### choices
1. A page with a sidebar on the left and the content on the right.
2. A form with labels in a left column and inputs in a right column.
3. A list of job applications with a company, a role, a date and a status for each one.
4. A row of three pricing cards, each with a name, a price and a button.

### why
The applications have rows (one per application) and columns (company, role, date, status) that mean the same thing in every row: that is tabular data. The sidebar, the form and the cards only need things placed side by side, which is CSS grid or flexbox. Labels belong to their inputs through `<label>`, not through table cells.
