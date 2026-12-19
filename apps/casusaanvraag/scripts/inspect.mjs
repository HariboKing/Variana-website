import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const reference = process.argv[2];
if (!/^VAR-[0-9a-f-]{36}$/.test(reference || '')) throw new Error('Gebruik: pnpm inspect VAR-<uuid> (alleen lokale simulatorregistraties).');
const root = fileURLToPath(new URL('../', import.meta.url));
const db = new DatabaseSync(resolve(root, '.local/cases.sqlite'), { readOnly: true });
console.log(db.prepare('SELECT reference,status,session_id,anthropic_request_id,created_at,updated_at,mode FROM case_requests WHERE reference=?').get(reference) || 'Referentie niet gevonden.');
db.close();
