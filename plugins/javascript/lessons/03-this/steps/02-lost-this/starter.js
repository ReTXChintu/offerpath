class Clicker {
  constructor() {
    this.count = 0;
  }

  click() {
    this.count += 1;
    return this.count;
  }

  startAuto(times) {
    for (let i = 1; i <= times; i++) {
      setTimeout(function () {
        this.click();
      }, i * 100);
    }
  }
}
