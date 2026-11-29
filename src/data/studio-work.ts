import type { PrototypeState, ScopedClient, ScopedProject, ProjectBriefSnapshot } from "./prototype-state";
import type { TodayTimeEntry } from "@/components/today/types";
import type { ChatMessage } from "@/components/chat/types";

type Values = {
  client: ScopedClient;
  project: ScopedProject;
  brief: ProjectBriefSnapshot;
  schedule: TodayTimeEntry;
  chat: Omit<ChatMessage, "readBy">;
};
type Kind = keyof Values;
export type WorkRow = { kind: Kind; data: Values[Kind] };
export type WorkChange = { kind: Kind; id: string; before: Values[Kind] | null; data: Values[Kind] | null };
export const workChatEvent = "brisk:shared-project-chat";
const key = (kind: Kind, id: string) => kind + "/" + id;
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
let active: StudioWork | null = null;
export const workFor = (studio: string) => (active?.studio === studio ? active : null);

export class StudioWork {
  private values = new Map<string, WorkRow>();
  private pending: WorkChange[] = [];
  private running?: Promise<void>;
  private closed = false;
  ready = false;
  constructor(
    readonly studio: string,
    private rpc: (changes: WorkChange[]) => Promise<WorkRow[]>,
    private publish: (stateChanged: boolean) => void,
    private report: (error: string) => void,
  ) {
    active?.close();
    active = this;
  }

  close() {
    this.closed = true;
    if (active === this) active = null;
  }
  rows<K extends Kind>(kind: K): Values[K][] {
    return [...this.values.values()].filter((row) => row.kind === kind).map((row) => row.data as Values[K]);
  }
  get hasPendingWrites() {
    return this.pending.length > 0;
  }
  hasProject(id: string) {
    return this.values.has(key("project", id));
  }
  private apply(op: WorkChange) {
    const k = key(op.kind, op.id);
    if (op.data) this.values.set(k, { kind: op.kind, data: op.data });
    else this.values.delete(k);
  }
  set<K extends Kind>(kind: K, id: string, data: Values[K] | null) {
    if (this.closed || !this.ready) throw new Error("Shared Studio work is loading. Try again in a moment.");
    const before = this.values.get(key(kind, id))?.data ?? null;
    if (equal(before, data)) return;
    const op = { kind, id, before, data };
    this.pending.push(op);
    this.apply(op);
    void this.sync().catch(() => {});
  }
  updateState(before: PrototypeState, after: PrototypeState) {
    const compare = <K extends Kind>(kind: K, left: Values[K][], right: Values[K][]) => {
      if (left === right) return;
      const old = new Map(left.map((row) => [row.id, row]));
      for (const row of right) {
        const prev = old.get(row.id);
        if (prev !== row && !equal(prev, row)) this.set(kind, row.id, row);
        old.delete(row.id);
      }
      for (const id of old.keys()) this.set(kind, id, null);
    };
    compare("client", before.clients, after.clients);
    compare("project", before.projects, after.projects);
    compare("brief", before.projectBriefSnapshots, after.projectBriefSnapshots);
  }
  sync(): Promise<void> {
    if (this.closed) return Promise.reject(new Error("Studio session closed."));
    if (!this.running) {
      // Batch synchronous project, client and Brief changes in one transaction.
      this.running = Promise.resolve()
        .then(async () => {
          do {
            const batch = this.pending.slice(0, 256);
          // A retried transaction must still match when one record was edited twice.
          const changes = new Map<string, WorkChange>();
          for (const op of batch) {
            const id = key(op.kind, op.id);
            const previous = changes.get(id);
            changes.set(id, previous ? { ...op, before: previous.before } : op);
          }
          const rows = await this.rpc([...changes.values()]);
          if (this.closed) return;
          this.pending.splice(0, batch.length);
          const next = new Map(rows.map((row) => [key(row.kind, row.data.id), row]));
            const old = this.values;
            this.values = next;
            for (const op of this.pending) this.apply(op);
            const changed = (kind: Kind) => {
              for (const [k, row] of next)
                if (row.kind === kind && !equal(row.data, old.get(k)?.data)) return true;
              for (const [k, row] of old) if (row.kind === kind && !next.has(k)) return true;
              return false;
            };
            const first = !this.ready;
            this.ready = true;
            this.publish(first || changed("project") || changed("client") || changed("brief"));
            if (first || changed("schedule")) window.dispatchEvent(new Event("brisk:studio-schedule"));
            if (first || changed("chat")) window.dispatchEvent(new Event(workChatEvent));
            this.report("");
          } while (this.pending.length && !this.closed);
        })
        .catch((e: Error) => {
          if (!this.closed) this.report(e.message);
          throw e;
        })
        .finally(() => {
          this.running = undefined;
        });
    }
    return this.running;
  }
}
