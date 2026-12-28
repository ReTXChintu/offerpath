function dailyTemperatures(temps) {
  const wait = new Array(temps.length).fill(0);
  const stack = []; // indexes of days still waiting, temperatures going down
  for (let i = 0; i < temps.length; i++) {
    while (stack.length && temps[stack[stack.length - 1]] < temps[i]) {
      const day = stack.pop();
      wait[day] = i - day;
    }
    stack.push(i);
  }
  return wait;
}
