export class CaseStore {
  constructor(db) { this.db = db; }
  get(owner, id) {
    return this.db.prepare('SELECT * FROM case_requests WHERE owner_key=? AND request_id=?').bind(owner, id).first();
  }
  async reserve({ owner, id, reference, hash, now, mode }) {
    // One atomic SQL statement enforces uniqueness AND the per-user rate limit.
    const result = await this.db.prepare(`INSERT INTO case_requests
      (owner_key,request_id,reference,payload_hash,status,created_at,updated_at,mode)
      SELECT ?,?,?,?,'pending',?,?,?
      WHERE (SELECT COUNT(*) FROM case_requests WHERE owner_key=? AND created_at>=?) < 3
      ON CONFLICT(owner_key,request_id) DO NOTHING`)
      .bind(owner, id, reference, hash, now, now, mode, owner, now - 600000).run();
    return result.meta.changes === 1;
  }
  async finish(owner, id, status, sessionId, requestId, now) {
    const result = await this.db.prepare(`UPDATE case_requests SET status=?,session_id=?,anthropic_request_id=?,updated_at=?
      WHERE owner_key=? AND request_id=? AND status='pending'`)
      .bind(status, sessionId, requestId, now, owner, id).run();
    if (result.meta.changes !== 1) throw new Error('registration_failed');
  }
}
