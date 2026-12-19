import { DatabaseSync } from 'node:sqlite';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export async function openLocalDatabase(path = ':memory:') {
  if (path !== ':memory:') await mkdir(dirname(path), { recursive: true });
  const sqlite = new DatabaseSync(path);
  sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  if (!sqlite.prepare('PRAGMA user_version').get().user_version) {
    const schema = await readFile(new URL('../migrations/0001_cases.sql', import.meta.url), 'utf8');
    sqlite.exec(`BEGIN; ${schema} PRAGMA user_version=1; COMMIT;`);
  }
  const db = {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      return { bind(...args) {
        return {
          async first() { return statement.get(...args) || null; },
          async run() { return { meta: { changes: Number(statement.run(...args).changes) } }; },
        };
      } };
    },
  };
  return { db, close: () => sqlite.close() };
}
