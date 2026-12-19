import { chmod, mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

export interface MailMessage {
  id: string;
  email: string;
  url: string;
  createdAt: string;
}

/**
 * Development-only mail transport. Magic links are written to a local
 * directory (git-ignored) with owner-only permissions and also kept in memory
 * so tests can read the link without touching the filesystem.
 *
 * In production this is replaced by an SMTP transport; the interface stays the
 * same.
 */
export class FileMailbox {
  private readonly directory: string;
  private readonly messages: MailMessage[] = [];

  constructor(directory: string) {
    this.directory = directory;
  }

  get path(): string {
    return this.directory;
  }

  async deliver(input: { email: string; url: string }): Promise<MailMessage> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });

    const message: MailMessage = {
      id: randomUUID(),
      email: input.email,
      url: input.url,
      createdAt: new Date().toISOString(),
    };

    await writeFile(join(this.directory, `${message.id}.json`), JSON.stringify(message, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
    await chmod(join(this.directory, `${message.id}.json`), 0o600).catch(() => undefined);

    this.messages.push(message);
    return message;
  }

  last(email?: string): MailMessage | undefined {
    if (!email) return this.messages.at(-1);
    const normalized = email.toLowerCase();
    return [...this.messages].reverse().find((m) => m.email.toLowerCase() === normalized);
  }

  clear(): void {
    this.messages.length = 0;
  }
}
