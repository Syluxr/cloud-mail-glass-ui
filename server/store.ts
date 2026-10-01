import { createClient } from "@libsql/client/web";
type Client = ReturnType<typeof createClient>;

export interface Access {
  version: number;
  blocked: boolean;
}
export interface Document<T = Record<string, unknown>> {
  value: T;
  version: number;
}
export interface Store {
  access(id: string): Promise<Access>;
  revision(): Promise<number>;
  revoke(id: string, blocked?: boolean): Promise<void>;
  block(id: string, blocked: boolean): Promise<void>;
  acquire(id: string): Promise<{ version: number; previous: boolean }>;
  release(id: string, version: number, blocked: boolean): Promise<void>;
  get<T>(key: string): Promise<Document<T> | null>;
  put(key: string, value: unknown, version: number): Promise<number>;
  remove(key: string): Promise<void>;
  close(): void;
}
export class Conflict extends Error {}
export class SqlStore implements Store {
  constructor(
    private client: Client,
    private scope: string,
  ) {}
  private revisionStatement() {
    return {
      sql: "INSERT INTO app_access(scope,user_id,version,blocked) VALUES(?,?,1,0) ON CONFLICT(scope,user_id) DO UPDATE SET version=version+1",
      args: [this.scope, "$revision"],
    };
  }
  async revision(): Promise<number> {
    return (await this.access("$revision")).version;
  }
  async access(id: string): Promise<Access> {
    // A write transaction pins this security read to the primary, not a stale replica.
    const [result] = await this.client.batch(
      [
        {
          sql: "SELECT version, blocked FROM app_access WHERE scope=? AND user_id=?",
          args: [this.scope, id],
        },
      ],
      "write",
    );
    const row = result!.rows[0];
    return {
      version: Number(row?.version ?? 0),
      blocked: Boolean(row?.blocked),
    };
  }
  async revoke(id: string, blocked?: boolean) {
    await this.client.batch(
      [
        {
          sql: `INSERT INTO app_access(scope,user_id,version,blocked) VALUES(?,?,1,?) ON CONFLICT(scope,user_id) DO UPDATE SET version=version+1${blocked === undefined ? "" : ",blocked=excluded.blocked"}`,
          args: [this.scope, id, Number(blocked ?? false)],
        },
        this.revisionStatement(),
      ],
      "write",
    );
  }
  async acquire(id: string) {
    const now = Date.now();
    const results = await this.client.batch(
      [
        {
          sql: "INSERT OR IGNORE INTO app_access(scope,user_id,version,blocked) VALUES(?,?,0,0)",
          args: [this.scope, id],
        },
        {
          sql: "SELECT blocked FROM app_access WHERE scope=? AND user_id=?",
          args: [this.scope, id],
        },
        {
          sql: "UPDATE app_access SET version=version+1,blocked=1,locked_until=? WHERE scope=? AND user_id=? AND locked_until<=? RETURNING version",
          args: [now + 180_000, this.scope, id, now],
        },
        this.revisionStatement(),
      ],
      "write",
    );
    const row = results[2]!.rows[0];
    if (!row) throw new Conflict("该用户正在处理另一项操作，请稍后刷新重试。");
    return {
      version: Number(row.version),
      previous: Boolean(results[1]!.rows[0]?.blocked),
    };
  }
  async release(id: string, version: number, blocked: boolean) {
    const result = await this.client.execute({
      sql: "UPDATE app_access SET blocked=?,locked_until=0 WHERE scope=? AND user_id=? AND version=?",
      args: [Number(blocked), this.scope, id, version],
    });
    if (result.rowsAffected !== 1)
      throw new Conflict("账号状态已再次变更，请刷新后检查结果。");
  }
  async block(id: string, blocked: boolean) {
    await this.client.execute({
      sql: "UPDATE app_access SET blocked=? WHERE scope=? AND user_id=?",
      args: [Number(blocked), this.scope, id],
    });
  }
  async get<T>(key: string): Promise<Document<T> | null> {
    const result = await this.client.execute({
      sql: "SELECT value,version FROM app_documents WHERE scope=? AND key=?",
      args: [this.scope, key],
    });
    const row = result.rows[0];
    return row
      ? {
          value: JSON.parse(String(row.value)) as T,
          version: Number(row.version),
        }
      : null;
  }
  async put(key: string, value: unknown, version: number) {
    const result =
      version === 0
        ? await this.client.execute({
            sql: "INSERT OR IGNORE INTO app_documents(scope,key,value,version) VALUES(?,?,?,1)",
            args: [this.scope, key, JSON.stringify(value)],
          })
        : await this.client.execute({
            sql: "UPDATE app_documents SET value=?,version=version+1 WHERE scope=? AND key=? AND version=?",
            args: [JSON.stringify(value), this.scope, key, version],
          });
    if (result.rowsAffected !== 1)
      throw new Conflict("资料已在其他窗口更新，请重新加载后再保存。");
    return version + 1;
  }
  async remove(key: string) {
    await this.client.execute({
      sql: "DELETE FROM app_documents WHERE scope=? AND key=?",
      args: [this.scope, key],
    });
  }
  close() {
    this.client.close();
  }
}
export function openStore(url: string, token: string, scope: string): Store {
  const parsed = new URL(url.replace(/^libsql:/, "https:"));
  if (parsed.protocol !== "https:" || parsed.username || parsed.password)
    throw new Error("Invalid Turso URL");
  return new SqlStore(
    createClient({ url: parsed.href, authToken: token }),
    scope,
  );
}
