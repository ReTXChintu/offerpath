// ==== file: salary-chart.ts ====
import { Component } from '@angular/core';

// Imagine a chart library here. Leave this file as it is.
console.log('salary-chart.ts was loaded');

@Component({
  selector: 'app-salary-chart',
  template: `<figure>Salaries by city</figure>`,
})
export class SalaryChart {}

// ==== file: job-page.ts ====
import { Component } from '@angular/core';
import { SalaryChart } from './salary-chart';

@Component({
  selector: 'app-job-page',
  imports: [SalaryChart],
  template: `
    <h1>Frontend Engineer</h1>
    <button type="button">Show salaries</button>
    <app-salary-chart />
  `,
})
export class JobPage {}
