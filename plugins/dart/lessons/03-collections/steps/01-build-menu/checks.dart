import 'lab.dart';
import 'main.dart';

void checks() {
  check('Signed out: Home, Sign in, Help', () {
    expect(buildMenu(signedIn: false), [
      'Home',
      'Sign in',
      'Help',
    ], 'buildMenu(signedIn: false)');
  });
  check('Signed in: Profile takes the place of Sign in', () {
    expect(buildMenu(signedIn: true), [
      'Home',
      'Profile',
      'Help',
    ], 'buildMenu(signedIn: true)');
  });
  check('An admin gets Admin after Profile', () {
    expect(buildMenu(signedIn: true, isAdmin: true), [
      'Home',
      'Profile',
      'Admin',
      'Help',
    ], 'buildMenu(signedIn: true, isAdmin: true)');
  });
  check('isAdmin without signing in adds nothing', () {
    expect(buildMenu(signedIn: false, isAdmin: true), [
      'Home',
      'Sign in',
      'Help',
    ], 'buildMenu(signedIn: false, isAdmin: true)');
  });
  check('Pinned names come right after Home', () {
    expect(buildMenu(signedIn: true, pinned: ['Jobs', 'Labs']), [
      'Home',
      'Pinned: Jobs',
      'Pinned: Labs',
      'Profile',
      'Help',
    ], "buildMenu(signedIn: true, pinned: ['Jobs', 'Labs'])");
  });
  check('An empty or missing pinned list adds nothing', () {
    expect(buildMenu(signedIn: false, pinned: []), [
      'Home',
      'Sign in',
      'Help',
    ], 'pinned: []');
    expect(buildMenu(signedIn: false, pinned: null), [
      'Home',
      'Sign in',
      'Help',
    ], 'pinned: null');
  });
}
