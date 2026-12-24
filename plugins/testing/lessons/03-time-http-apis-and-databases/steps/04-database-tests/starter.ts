import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { migrate, createUserRepo } from './src/userRepo';

const SQL = await initSqlJs(); // load the SQLite engine once per file

describe('userRepo', () => {
  let db: Database;
  let repo: ReturnType<typeof createUserRepo>;

  // TODO: beforeEach -> a NEW in-memory database for every test:
  //   db = new SQL.Database(); migrate(db); repo = createUserRepo(db);
  // TODO: afterEach -> db.close();

  it('adds a user and finds it by email', () => {
    db = new SQL.Database(); // (move this setup into beforeEach)
    migrate(db);
    repo = createUserRepo(db);

    repo.add('asha@test.com', 'Asha');
    expect(repo.findByEmail('asha@test.com')?.name).toBe('Asha');
  });

  // TODO: it('finds a user by email in any letter case', ...)
  // TODO: it('refuses a second user with the same email', ...)
  // TODO: it('deactivate() changes only that one user', ...)
  // TODO: it('listActive() leaves out deactivated users', ...)
});
