---
id: modules
title: Module boundaries, dynamic modules and circles
order: 4
minutes: 18
interviewWeight: 3
topics: [nestjs, nestjs modules, nestjs dynamic modules, nestjs forwardref]
---

## step exports
title: Works in one module, can't be resolved in another
kind: code
lang: typescript
check: script
minutes: 5

### concept
A module is a **boundary**. Its providers are private unless it says otherwise, and seeing another module's provider takes two agreements:

1. the owner lists it in `exports`;
2. the user lists the owner **module** in `imports`.

```ts
@Module({ providers: [ClockService], exports: [ClockService] })
export class ClockModule {}

@Module({ imports: [ClockModule], providers: [AlarmService] })
export class AlarmModule {}
```

Miss either one and Nest stops at startup: "Nest can't resolve dependencies of the AlarmService (?). Please make sure that the argument ClockService at index [0] is available in the AlarmModule module." It tells you which class, which argument and which **module**; read all three.

The tempting wrong fix is to add `ClockService` to `AlarmModule`'s own `providers`. The error goes away, but now there are **two instances**, one per module. With a cache, a counter or a connection inside, they drift apart.

`@Global()` makes a module's exports visible everywhere without importing it. Keep it for true infrastructure (config, logging): it hides who depends on what.

### interview
Providers are private to their module. To share one, the owning module exports it and the other module imports that module. If a provider can't be resolved in one module only, I check exports, then imports, then whether it is listed under the same token. I don't add the provider to the second module, because that creates a second instance with its own state.

### task
`ApplicationsModule` uses `MailService`, which belongs to `MailModule`, and the app doesn't start. Fix the boundary so both modules share **one** `MailService`: `GET /mail/sent` must count the mails that `POST /applications` sends.

### hints
1. Read the error: which module is missing the service, and which module owns it? Both have something to declare.
2. The owner has to export the service, and the applications module has to import the owner module. Don't list the service among the second module's providers.

### why
One instance, owned by `MailModule`, visible to whoever imports it. The count proved it: with a second copy in `ApplicationsModule` the app would have started too, and answered zero.

## step dynamic-modules
title: "Dynamic modules: forRoot and forFeature"
kind: code
lang: typescript
check: script
minutes: 7

### concept
`ConfigModule.forRoot({ … })`, `TypeOrmModule.forFeature([User])`: these are **static methods that return a module**. A plain `@Module()` is fixed; a dynamic one is built from arguments:

```ts
@Module({})
export class LimitModule {
  static forRoot(options: LimitOptions): DynamicModule {
    return {
      module: LimitModule,
      global: true,
      providers: [{ provide: LIMIT_OPTIONS, useValue: options }, LimitService],
      exports: [LimitService],
    };
  }
}
```

The returned object has the same keys as `@Module()`, plus `module` (which class this is) and `global`. The names are a convention:

- **`forRoot`** once, in the root module: the options and the shared parts, usually `global: true`;
- **`forFeature`** in each module that wants a piece of its own (a repository, a queue), using what `forRoot` set up;
- **`forRootAsync`** when the options need injected values. `ConfigurableModuleBuilder` can write these methods for you.

For each `forFeature('…')` you need a **token per name**, so a small function makes it, the way `getRepositoryToken(User)` does.

### interview
A dynamic module is a static method that returns module metadata, so a module can take options. By convention forRoot is called once for the shared configuration, often as a global module, and forFeature is called in each feature module to register something specific, such as one repository. The feature's provider gets its own token, made from its name.

### task
Finish `FilesModule`:

- `forRoot({ bucket })` provides the options under `FILES_OPTIONS`, and makes them visible in every module;
- `forFeature(name)` provides a `Folder` under the token `folderToken(name)`, made from the bucket and the name, and exports it.

`new Folder('acme', 'cv').pathOf('a.pdf')` is `acme/cv/a.pdf`. Each feature module sees only the folder it asked for.

### hints
1. Both methods return an object with the same keys as the Module decorator, plus the module's own class. Which of the two has to be visible from everywhere?
2. forRoot returns a global module whose provider is the options as a value, and it exports that token. forFeature returns a provider for the name's token, made by a factory that gets the options injected, and exports the same token.

### why
Two feature modules asked for two folders and each got its own, built from options that were given once. This is how `TypeOrmModule`, `BullModule` and `ConfigModule` work inside; now you can read their code.

## step circular
title: Two services that need each other
kind: code
lang: typescript
check: script
minutes: 6

### concept
`JobsService` needs `CompaniesService`, and the other way round. With two files, each imports the other. While the first one loads, the class from the second **doesn't exist yet**, so the metadata holds `undefined` instead of a class, and Nest says it can't resolve the dependency. (In an ES module project the same circle shows as "Cannot access … before initialization".)

`forwardRef` answers "look it up later": the arrow function runs once both files are loaded.

```ts
constructor(
  @Inject(forwardRef(() => TeamsService))
  private readonly teams: TeamsService,
) {}
```

Write it on **both sides**. Only the file that loads first gets the hole, so one side can be enough today; then somebody reorders the imports and the app stops starting. Two *modules* that import each other need the same in `imports: [forwardRef(() => TeamsModule)]`.

It works, but it is a repair. A circle usually says that a piece is in the wrong place. Better ways out, in order:

1. move the shared part into a **third** service that both use;
2. let one side **emit an event** instead of calling the other;
3. `forwardRef`, when you can't change the design now.

Constructors must not call the other service: one of the two is not ready yet.

### interview
A circular dependency shows as a dependency Nest can't resolve although the import looks right: one file was not loaded yet when the other's metadata was written. forwardRef on both sides makes Nest resolve it later. I treat it as a smell, though: usually I extract the shared logic into a third provider, or replace one direction with an event.

### task
The two services sit in two files (each starts after its `// ==== file: … ====` line). The app doesn't start. Keep both services as they are, and break the circle with `forwardRef`.

### hints
1. The error names an argument, but not its class, although the import is right there. At the moment the decorator runs, has the other file finished loading?
2. In each service, put the Inject decorator on the constructor parameter and give it forwardRef with an arrow function that returns the other class.

### why
The arrow functions ran after both files had loaded, so both classes existed by then. In a review, say the next sentence too: `companyName` could move to a small service that both use, and the circle would be gone.
