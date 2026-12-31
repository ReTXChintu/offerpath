import { Component } from '@angular/core';

@Component({
  selector: 'app-panel',
  template: `
    <section>
      <header><ng-content select="[panel-title]">Untitled</ng-content></header>
      <div class="body"><ng-content /></div>
      <footer><ng-content select="[panel-actions]" /></footer>
    </section>
  `,
})
export class Panel {}
