import type { FactoryInbox, FactoryMailItem, FactoryMailMessage } from "@factory_ai/types";


import {
  BadGatewayException, BadRequestException, ConflictException, ForbiddenException, HttpException,
  Injectable, NotFoundException, ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { convert } from "html-to-text";
import { FetchMessageObject, ImapFlow, MailboxObject, MessageStructureObject } from "imapflow";

const INBOX_LIMIT = 25;
const BODY_BYTES = 96 * 1024;
const PREVIEW_CHARS = 20_000;
const IMAP_UINT32_MAX = 4_294_967_295;

@Injectable()
export class MailService {
  constructor(private readonly config: ConfigService) {}

  inbox(userId: number | undefined): Promise<FactoryInbox> {
    return this.readInbox(userId, async (client, mailbox) => {
      const messages = mailbox.exists
        ? await client.fetchAll(`${Math.max(1, mailbox.exists - INBOX_LIMIT + 1)}:${mailbox.exists}`, {
            envelope: true, flags: true, internalDate: true,
          })
        : [];
      return {
        uidValidity: mailbox.uidValidity.toString(),
        messages: messages.sort((a, b) => b.uid - a.uid).map(toMailItem),
      };
    });
  }

  message(userId: number | undefined, validity: string, rawUid: string): Promise<FactoryMailMessage> {
    if (!isImapId(validity) || !isImapId(rawUid)) {
      throw new BadRequestException("The message reference is invalid. Reload the inbox.");
    }
    const uid = Number(rawUid);
    return this.readInbox(userId, async (client, mailbox) => {
      if (mailbox.uidValidity.toString() !== validity) {
        throw new ConflictException("This inbox changed. Reload the message list.");
      }
      const message = await client.fetchOne(uid, {
        envelope: true, flags: true, internalDate: true, bodyStructure: true,
      }, { uid: true });
      if (!message) throw new NotFoundException("This message is no longer in the inbox.");

      const item = toMailItem(message);
      const structure = message.bodyStructure;
      if (!structure) return { ...item, body: null, truncated: false };
      const part = findBody(structure, "text/plain") ?? findBody(structure, "text/html");
      if (!part) return { ...item, body: null, truncated: false };

      const { content } = await client.download(uid, part.part || "1", { uid: true, maxBytes: BODY_BYTES + 1 });
      if (!content) throw new NotFoundException("This message body is no longer available.");

      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of content) {
        const data = Buffer.from(chunk);
        chunks.push(data.subarray(0, Math.max(0, BODY_BYTES - bytes)));
        bytes += data.length;
        if (bytes > BODY_BYTES) break;
      }
      const text = new TextDecoder().decode(Buffer.concat(chunks), { stream: bytes > BODY_BYTES });
      const body = part.type.toLowerCase() === "text/html"
        ? convert(text, {
            wordwrap: false,
            selectors: [{ selector: "a", options: { ignoreHref: true } }, { selector: "img", format: "skip" }],
          }).trim()
        : text.trim();
      return {
        ...item,
        body: body.slice(0, PREVIEW_CHARS) || null,
        truncated: bytes > BODY_BYTES || body.length > PREVIEW_CHARS,
      };
    });
  }

  private async readInbox<T>(
    userId: number | undefined,
    read: (client: ImapFlow, mailbox: MailboxObject) => Promise<T>,
  ): Promise<T> {
    const allowedId = this.config.get<string>("JARVIS_USER_ID")?.trim();
    if (!allowedId || !isImapId(allowedId)) {
      throw new ServiceUnavailableException("Factory mail access is not configured.");
    }
    if (userId !== Number(allowedId)) throw new ForbiddenException("This mailbox is linked to another account.");

    const user = this.config.get<string>("AI_MAIL_USERNAME")?.trim();
    const pass = this.config.get<string>("AI_MAIL_PASSWORD");
    const host = this.config.get<string>("AI_MAIL_IMAP_HOST")?.trim() || "mail.kiswiresea.com";
    const port = Number(this.config.get<string>("AI_MAIL_IMAP_PORT") || 993);
    if (!user || !pass || !Number.isInteger(port) || port < 1 || port > 65_535) {
      throw new ServiceUnavailableException("Factory mail access is not configured correctly.");
    }

    const client = new ImapFlow({
      host,
      port,
      secure: true,
      tls: { rejectUnauthorized: true, minVersion: "TLSv1.2" },
      auth: { user, pass },
      logger: false,
      disableAutoIdle: true,
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 8000,
    });
    client.on("error", () => client.close());
    const deadline = setTimeout(() => client.close(), 14_000);
    try {
      await client.connect();
      const mailbox = await client.mailboxOpen("INBOX", { readOnly: true });
      if (mailbox.readOnly === false) {
        throw new BadGatewayException("The mail server did not open the inbox in read-only mode.");
      }
      return await read(client, mailbox);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new BadGatewayException("Could not read Factory mail. Check the IMAP connection and mailbox settings.");
    } finally {
      clearTimeout(deadline);
      client.close();
    }
  }
}

function isImapId(value: string) {
  return /^[1-9]\d{0,9}$/.test(value) && Number(value) <= IMAP_UINT32_MAX;
}

function findBody(node: MessageStructureObject, type: "text/plain" | "text/html"): MessageStructureObject | undefined {
  const contentType = node.type.toLowerCase();
  if (node.disposition?.toLowerCase() === "attachment" || node.dispositionParameters?.filename ||
      node.parameters?.name || contentType.startsWith("message/")) return undefined;
  if (contentType === type) return node;
  for (const child of node.childNodes ?? []) {
    const found = findBody(child, type);
    if (found) return found;
  }
  return undefined;
}

function toMailItem(message: FetchMessageObject): FactoryMailItem {
  const sender = message.envelope?.from?.[0];
  const date = message.internalDate ?? message.envelope?.date;
  const timestamp = date ? new Date(date) : null;
  return {
    uid: message.uid,
    subject: message.envelope?.subject?.trim() || "(No subject)",
    sender: sender?.name && sender.address && sender.name !== sender.address
      ? `${sender.name} <${sender.address}>`
      : sender?.address || sender?.name || null,
    receivedAt: timestamp && Number.isFinite(timestamp.getTime()) ? timestamp.toISOString() : null,
    unread: message.flags ? !message.flags.has("\\Seen") : false,
  };
}
