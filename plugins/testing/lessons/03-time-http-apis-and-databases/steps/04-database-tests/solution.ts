import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { migrate, createUserRepo } from './src/userRepo';

const SQL = await initSqlJs();

describe('userRepo', () => {
  let db: Database;
  let repo: ReturnType<typeof createUserRepo>;

  beforeEach(() => {
    db = new SQL.Database(); // empty in-memory database: every test starts clean
    migrate(db);
    repo = createUserRepo(db);
  });

  afterEach(() => {
    db.close();
  });

  it('adds a user and finds it by email', () => {
    repo.add('asha@test.com', 'Asha');
    expect(repo.findByEmail('asha@test.com')).toMatchObject({ name: 'Asha', active: true });
  });

  it('finds a user by email in any letter case', () => {
    repo.add('asha@test.com', 'Asha');
    expect(repo.findByEmail('ASHA@Test.com')?.name).toBe('Asha');
  });

  it('returns undefined for an unknown email', () => {
    expect(repo.findByEmail('nobody@test.com')).toBeUndefined();
  });

  it('refuses a second user with the same email', () => {
    repo.add('asha@test.com', 'Asha');
    expect(() => repo.add('asha@test.com', 'Asha Two')).toThrow(/UNIQUE/);
  });

  it('deactivate() changes only that one user', () => {
    const asha = repo.add('asha@test.com', 'Asha');
    repo.add('ravi@test.com', 'Ravi');

    repo.deactivate(asha.id);

    expect(repo.findByEmail('asha@test.com')?.active).toBe(false);
    expect(repo.findByEmail('ravi@test.com')?.active).toBe(true);
  });

  it('listActive() leaves out deactivated users', () => {
    const asha = repo.add('asha@test.com', 'Asha');
    repo.add('ravi@test.com', 'Ravi');
    repo.deactivate(asha.id);

    expect(repo.listActive().map((u) => u.name)).toEqual(['Ravi']);
  });
});
