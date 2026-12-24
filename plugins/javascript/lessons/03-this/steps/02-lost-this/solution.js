class Clicker {
  constructor() {
    this.count = 0;
    this.click = this.click.bind(this);
  }

  click() {
    this.count += 1;
    return this.count;
  }

  startAuto(times) {
    for (let i = 1; i <= times; i++) {
      setTimeout(() => {
        this.click();
      }, i * 100);
    }
  }
}
