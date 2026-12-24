---
id: classes
title: Prototypes and classes
order: 4
minutes: 15
interviewWeight: 2
topics: [javascript, prototypes, classes, inheritance]
---

## step prototype-chain
title: The prototype chain
kind: predict
minutes: 3
answer: 1

### concept
Every object has a hidden link to another object, its **prototype**. When you read `obj.x` and `obj` has no own `x`, JavaScript looks in the prototype, then in the prototype's prototype, and so on. This is the **prototype chain**. It ends at `Object.prototype`, whose prototype is `null`.

```js
function User(name) { this.name = name; }            // own property on each object
User.prototype.hi = function () { return 'Hi ' + this.name; };  // shared by all users

const a = new User('Asha');
a.hi();                                  // found on User.prototype
Object.getPrototypeOf(a) === User.prototype;   // true
Object.hasOwn(a, 'hi');                  // false: it is inherited
```

Methods live **once** on the prototype, and all instances share them. That saves memory.

An own property with the same name **shadows** the inherited one. Delete the own property and the inherited one is visible again.

`class` is nicer syntax for exactly this: methods in a class body go on `ClassName.prototype`.

### interview
Objects inherit through the prototype chain: if a property isn't on the object itself, JavaScript looks it up on its prototype, and so on up to Object.prototype. Classes are syntax over this: class methods live on the prototype and are shared by all instances, while fields set in the constructor are own properties.

### task
What does this print?

```js
function Animal(name) { this.name = name; }
Animal.prototype.speak = function () { return this.name + ' makes a sound'; };

const rex = new Animal('Rex');
rex.speak = function () { return 'Woof'; };
const first = rex.speak();
delete rex.speak;
console.log(first, '|', rex.speak(), '|', Object.hasOwn(rex, 'speak'));
```

### choices
1. `Woof | Woof | true`
2. `Woof | Rex makes a sound | false`
3. `Rex makes a sound | Rex makes a sound | false`
4. `Woof | undefined | false`

### why
The own `speak` shadows the prototype's one, so the first call says "Woof". `delete` removes only the own property; the lookup then finds `Animal.prototype.speak` again. `Object.hasOwn` is false because `speak` is now only inherited.

## step private-fields
title: A class with #private fields and static
kind: code
lang: javascript
check: script
minutes: 6

### concept
A modern class:

```js
class Temperature {
  #celsius = 0;                    // private field: only code inside the class can see it
  static #created = 0;             // private static: one value for the class

  constructor(celsius) { this.#celsius = celsius; Temperature.#created += 1; }

  get fahrenheit() { return this.#celsius * 9 / 5 + 32; }   // a getter: read like a property
  static fromFahrenheit(f) { return new Temperature((f - 32) * 5 / 9); }  // called on the class
  static get created() { return Temperature.#created; }
}
```

- `#name` fields are **truly private**: `t.#celsius` outside the class is a syntax error, they don't show in `Object.keys` or `JSON.stringify`, and they can't be changed from outside. (An `_name` underscore is only a convention.)
- A **getter** without a setter makes a read-only property.
- **static** members belong to the class itself (`Temperature.fromFahrenheit(…)`), not to instances. Static factory methods like `fromJSON` or `fromFahrenheit` are common.
- Throw an `Error` (or `RangeError`) for invalid input, so a bad state can never exist.

### interview
I use #private fields for state that must only change through the class's methods; unlike an underscore convention they're enforced by the language. Getters give read-only access, and static methods belong to the class, which is where I put factory methods like fromJSON. The class validates input in its methods so an invalid state can't be created.

### task
Write `class BankAccount`:

- `new BankAccount(owner)` starts with balance 0; `owner` is a normal public field;
- the balance is a **private** field; a `balance` getter reads it (no setter);
- `deposit(amount)` adds money and `withdraw(amount)` takes it out; both return the new balance;
- both throw a `RangeError` when `amount` is not a positive number, and `withdraw` throws a `RangeError` when there is not enough money;
- `static fromJSON({ owner, balance })` makes an account with that starting balance.

### hints
1. A private field starts with a hash sign and must be declared in the class body before you use it.
2. fromJSON is a static method: create a new account inside it, then add the starting balance with deposit (when it is above zero) and return the account.
3. Check the amount first in both methods: not a number, zero or negative means throw.

## step extends
title: extends and super
kind: code
lang: javascript
check: script
minutes: 5

### concept
`class B extends A` makes B's prototype inherit from A's.

- In B's constructor you **must** call `super(…)` **before** using `this`. Until `super` runs, `this` does not exist, and touching it throws a `ReferenceError`.
- To override a method, define it again in B. Call the parent's version with `super.method(…)`.
- `instanceof` walks the prototype chain: an instance of B is also `instanceof A`.

```js
class Admin extends User {
  constructor(name, level) {
    super(name);           // runs User's constructor first
    this.level = level;
  }
  hi() { return super.hi() + ' (admin)'; }
}
```

Interviewers like to ask "composition or inheritance?" Prefer composition (objects that hold other objects) for sharing behaviour; use inheritance for a real "is a" relation, and keep the chain short.

### interview
extends sets up the prototype chain between two classes. A subclass constructor has to call super before it can use this, and an overriding method can reuse the parent's logic with super.method. I keep inheritance shallow and prefer composition when the relationship isn't a clear "is a".

### task
`BankAccount` is given (from the last step). Finish `SavingsAccount extends BankAccount`:

- `new SavingsAccount(owner, rate)` stores `rate` (for example `0.05`);
- `addInterest()` deposits `balance * rate` and returns the new balance;
- `withdraw(amount)` allows at most **3** withdrawals per account; the 4th throws an `Error` with the message `Withdrawal limit reached`. Otherwise it does what the parent's `withdraw` does.

The constructor in the starter throws right now. Read the error.

### hints
1. The error says this is used too early. In a subclass constructor, what must happen before the first use of this?
2. In withdraw, count the calls on the instance, throw when the limit is passed, and hand the real work to the parent's method through super.
