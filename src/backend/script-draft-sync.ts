import { fingerprintScript, type SharedScriptDocument, type SharedScriptSnapshot } from "@/data/shared-script";
import { SharedScriptError, type SharedScriptAccess } from "./shared-script";

type Events = {
  pending(document: SharedScriptDocument | null, revision: number): void;
  saved(savedAt: string): void;
  changed(snapshot: SharedScriptSnapshot): void;
  error(error: unknown): void;
};

/** One writer per open editor. A retry uses the last acknowledged server revision. */
export class ScriptDraftSync {
  private revision: number;
  private savedDocument: string;
  private draft: { document: SharedScriptDocument; fingerprint: string } | null = null;
  private running?: Promise<number>;
  private stopped = false;
  private conflict = false;

  constructor(private readonly access: SharedScriptAccess, snapshot: SharedScriptSnapshot,
    initial: SharedScriptDocument, private readonly events: Events) {
    this.revision = snapshot.revision;
    this.savedDocument = fingerprintScript(snapshot.document ?? initial);
  }

  get dirty() { return !!this.draft; }

  edit(document: SharedScriptDocument) {
    const fingerprint = fingerprintScript(document);
    if (fingerprint === this.draft?.fingerprint || (!this.draft && fingerprint === this.savedDocument)) return;
    this.draft = { document, fingerprint };
    this.events.pending(document, this.revision);
  }

  markConflict() { this.conflict = true; }

  flush() {
    if (this.stopped) return Promise.reject(new SharedScriptError("42501"));
    if (this.conflict) return Promise.reject(new SharedScriptError("40001"));
    if (!this.running) this.running = this.save().finally(() => { this.running = undefined; });
    return this.running;
  }

  private async save() {
    try {
      while (this.draft && !this.stopped) {
        const sent = this.draft;
        if (sent.fingerprint !== this.savedDocument) {
          const receipt = await this.access.save(this.revision, sent.document);
          if (this.stopped) break;
          this.revision = receipt.revision;
          this.savedDocument = sent.fingerprint;
          this.events.saved(receipt.savedAt);
        }
        if (this.draft === sent) this.draft = null;
        this.events.pending(this.draft?.document ?? null, this.revision);
      }
      return this.revision;
    } catch (error) {
      if (error instanceof SharedScriptError && error.code === "40001") this.conflict = true;
      if (!this.stopped) this.events.error(error);
      throw error;
    }
  }

  async refresh() {
    if (this.dirty || this.running || this.stopped) return;
    try {
      const server = await this.access.read();
      if (this.dirty || this.running || this.stopped) return;
      if (server.revision === this.revision) return true;
      if (server.revision < this.revision) throw new SharedScriptError("42501");
      this.revision = server.revision;
      this.savedDocument = fingerprintScript(server.document);
      this.events.changed(server);
      return true;
    } catch (error) {
      if (!this.stopped) this.events.error(error);
    }
  }

  async release(version: string, document: SharedScriptDocument) {
    this.edit(document);
    const revision = await this.flush();
    if (this.stopped) throw new SharedScriptError("42501");
    if (this.savedDocument !== fingerprintScript(document)) throw new SharedScriptError("40001");
    await this.access.release(revision, version);
  }

  async close() {
    try { await this.flush(); }
    finally { this.stopped = true; }
  }
}
