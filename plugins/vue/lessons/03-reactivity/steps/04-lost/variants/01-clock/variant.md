`useTimer` keeps its state in a `reactive` object and returns it. In `TimerPage.vue` the page always shows **0 s, stopped**, whatever you click, and **Reset** helps nobody.

Make the page follow the timer:

- **Start** shows **0 s, running**, and every second adds one;
- **Stop** stops it, and the seconds stay;
- **Reset** goes back to **0 s, stopped**, and after it **Start** works again.

You may change both files. Keep the names `useTimer`, `start`, `stop` and `reset`, and call `useTimer` once.
