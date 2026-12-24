// Hidden checks for the CLIENT lessons (the learner writes GraphQL operations).
import { Kind, visit } from 'graphql';

const ops = (doc) => doc.definitions.filter((d) => d.kind === Kind.OPERATION_DEFINITION);

function varDef(doc, name) {
  for (const op of ops(doc)) {
    const v = (op.variableDefinitions ?? []).find((d) => d.variable.name.value === name);
    if (v) return v;
  }
  return null;
}

function typeString(t) {
  if (t.kind === Kind.NON_NULL_TYPE) return `${typeString(t.type)}!`;
  if (t.kind === Kind.LIST_TYPE) return `[${typeString(t.type)}]`;
  return t.name.value;
}

const needVar = (name, type) => ({
  name: `Declares the variable $${name}: ${type}`,
  test: (doc) => {
    const v = varDef(doc, name);
    if (!v) return `No variable $${name} is declared. Declare it after the operation name: query Name($${name}: ${type}) { ... }`;
    if (typeString(v.type) !== type) return `$${name} has type ${typeString(v.type)}, but it should be ${type}.`;
    return null;
  },
});

function aliases(doc) {
  const out = [];
  visit(doc, { Field(node) { if (node.alias) out.push(node.alias.value); } });
  return out;
}

const needAliases = (...names) => ({
  name: `Uses the aliases ${names.join(' and ')}`,
  test: (doc) => {
    const have = aliases(doc);
    const missing = names.filter((n) => !have.includes(n));
    return missing.length ? `Missing alias: ${missing.join(', ')}. Write it like  ${missing[0]}: fieldName(...) { ... }` : null;
  },
});

const noLiteralArg = (field, arg) => ({
  name: `${field}(${arg}: ...) uses a variable, not a hard-coded value`,
  test: (doc) => {
    let bad = false;
    visit(doc, {
      Field(node) {
        if (node.name.value !== field) return;
        const a = (node.arguments ?? []).find((x) => x.name.value === arg);
        if (a && a.value.kind !== Kind.VARIABLE) bad = true;
      },
    });
    return bad ? `${field}(${arg}: ...) still has a hard-coded value. Use the variable instead, like ${field}(${arg}: $${arg}).` : null;
  },
});

export const clientSpecs = {
  'what-is-graphql': {},
  'first-query': {},
  arguments: {},

  variables: {
    ast: [needVar('id', 'ID!'), noLiteralArg('user', 'id')],
    cases: [
      { name: 'Works with variables { "id": "2" }', variables: { id: '2' } },
      { name: 'Works with variables { "id": "3" }', variables: { id: '3' } },
    ],
  },

  'operation-names': {
    ast: [{
      name: 'Has two operations named UserNames and PostTitles',
      test: (doc) => {
        const names = ops(doc).map((o) => o.name?.value ?? '(no name)');
        const missing = ['UserNames', 'PostTitles'].filter((n) => !names.includes(n));
        return missing.length ? `Missing operation name(s): ${missing.join(', ')}. Your operations are: ${names.join(', ')}.` : null;
      },
    }],
    cases: [
      { name: 'UserNames returns the user names', operationName: 'UserNames' },
      { name: 'PostTitles returns the post titles', operationName: 'PostTitles' },
    ],
  },

  aliases: { ast: [needAliases('alice', 'bob')] },

  fragments: {
    ast: [
      {
        name: 'Defines fragment UserCard on User',
        test: (doc) => {
          const f = doc.definitions.find((d) => d.kind === Kind.FRAGMENT_DEFINITION && d.name.value === 'UserCard');
          if (!f) return 'There is no fragment named UserCard. Add: fragment UserCard on User { id name email }';
          if (f.typeCondition.name.value !== 'User') return `UserCard is "on ${f.typeCondition.name.value}", but it should be "on User".`;
          return null;
        },
      },
      {
        name: 'Uses ...UserCard in both places',
        test: (doc) => {
          let n = 0;
          visit(doc, { FragmentSpread(node) { if (node.name.value === 'UserCard') n++; } });
          return n >= 2 ? null : `...UserCard is used ${n} time(s). Use it in users { } and in author { }.`;
        },
      },
    ],
  },

  mutations: {
    ast: [
      {
        name: 'It is a mutation',
        test: (doc) => (ops(doc).some((o) => o.operation === 'mutation') ? null : 'The operation must start with the keyword "mutation", not "query".'),
      },
      needAliases('first', 'second'),
    ],
  },

  'input-types': {
    ast: [needVar('input', 'CreatePostInput!'), {
      name: 'createPost(input: $input) uses the variable',
      test: (doc) => {
        let ok = false;
        visit(doc, {
          Field(node) {
            if (node.name.value === 'createPost') ok = (node.arguments ?? []).some((a) => a.name.value === 'input' && a.value.kind === Kind.VARIABLE);
          },
        });
        return ok ? null : 'Pass the variable: createPost(input: $input)';
      },
    }],
    cases: [
      { name: 'Creates a post for author 3', variables: { input: { title: 'My first GraphQL post', body: 'Hello!', authorId: '3' } } },
      { name: 'Creates a PUBLISHED post for author 1', variables: { input: { title: 'Second post', body: 'Hi', authorId: '1', status: 'PUBLISHED' } } },
    ],
  },

  enums: {
    ast: [needVar('status', 'PostStatus!'), noLiteralArg('posts', 'status')],
    cases: [
      { name: 'Works with { "status": "DRAFT" }', variables: { status: 'DRAFT' } },
      { name: 'Works with { "status": "ARCHIVED" }', variables: { status: 'ARCHIVED' } },
    ],
  },

  'errors-array': {
    ast: [needAliases('alice', 'ghost')],
    compare: 'body',
    cases: [{ name: 'data.alice has a name, data.ghost is null, and errors has path ["ghost"]' }],
  },
};
