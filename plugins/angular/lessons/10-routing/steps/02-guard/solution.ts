import { Component, Service, inject, input, signal } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';

@Service()
export class Account {
  readonly loggedIn = signal(false);
}

export const loggedInGuard: CanActivateFn = (route, state) =>
  inject(Account).loggedIn() ||
  inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });

@Component({ selector: 'app-home', template: `<h1>Welcome</h1>` })
export class Home {}

@Component({ selector: 'app-applications', template: `<h1>My applications</h1>` })
export class Applications {}

@Component({
  selector: 'app-login-page',
  template: `
    <h1>Log in</h1>
    <button type="button" (click)="logIn()">Log in</button>
  `,
})
export class LoginPage {
  private readonly account = inject(Account);
  private readonly router = inject(Router);
  /** The query parameter, bound by the router. */
  readonly returnUrl = input('/');

  logIn() {
    this.account.loggedIn.set(true);
    this.router.navigateByUrl(this.returnUrl() ?? '/');
  }
}

export const routes: Routes = [
  { path: '', component: Home },
  { path: 'login', component: LoginPage },
  { path: 'applications', component: Applications, canActivate: [loggedInGuard] },
];
