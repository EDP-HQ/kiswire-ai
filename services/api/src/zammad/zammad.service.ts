import type { ZammadTicketSummary } from "@factory_ai/types";
import {
  BadGatewayException, BadRequestException, Injectable, NotFoundException, ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { convert } from "html-to-text";

type Ticket = {
  id: number;
  number: string;
  title: string;
  state?: string;
  group?: string;
  owner?: string;
};

type Article = {
  id: number;
  body?: string;
  content_type?: string;
  sender?: string;
  created_at?: string;
};

@Injectable()
export class ZammadService {
  constructor(private readonly config: ConfigService) {}

  async summarize(number: string): Promise<ZammadTicketSummary> {
    if (!/^\d{1,32}$/.test(number)) {
      throw new BadRequestException("Enter a ticket number using digits only.");
    }

    const token = this.config.get<string>("ZAMMAD_API_TOKEN")?.trim();
    const base = this.getBaseUrl();
    if (!token) throw new ServiceUnavailableException("Zammad ticket lookup is not configured.");

    const search = new URL("api/v1/tickets/search", base);
    search.searchParams.set("query", `number:${number}`);
    search.searchParams.set("expand", "true");
    const tickets = await this.getList<Ticket>(search, token);
    const ticket = tickets.find((item) => item?.number === number);
    if (!ticket) throw new NotFoundException("No accessible Zammad ticket matches that number.");
    if (!Number.isSafeInteger(ticket.id) || ticket.id < 1 || typeof ticket.title !== "string") {
      throw new BadGatewayException("Zammad returned an invalid ticket.");
    }

    const articlesUrl = new URL(`api/v1/ticket_articles/by_ticket/${ticket.id}`, base);
    const articles = await this.getList<Article>(articlesUrl, token);
    const messages = articles
      .filter((article) => article && article.sender !== "System" && typeof article.body === "string")
      .sort((a, b) => (Date.parse(a.created_at ?? "") - Date.parse(b.created_at ?? "")) || a.id - b.id)
      .map((article) => ({ sender: article.sender, text: articleExcerpt(article) }))
      .filter((article) => article.text);
    const first = messages.find((article) => article.sender === "Customer") ?? messages[0];
    const latest = messages.at(-1);

    return {
      number,
      title: ticket.title,
      url: new URL(`#ticket/zoom/${ticket.id}`, base).href,
      state: ticket.state ?? null,
      group: ticket.group ?? null,
      owner: ticket.owner === "-" ? "Unassigned" : ticket.owner ?? null,
      request: first?.text ?? null,
      latestUpdate: latest && latest.text !== first?.text ? latest.text : null,
    };
  }

  private getBaseUrl(): URL {
    const address = this.config.get<string>("ZAMMAD_BASE_URL")?.trim();
    if (!address) throw new ServiceUnavailableException("Zammad ticket lookup is not configured.");

    let url: URL;
    try {
      url = new URL(address);
    } catch {
      throw new ServiceUnavailableException("Zammad needs a valid HTTPS base URL.");
    }
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
      throw new ServiceUnavailableException("Zammad needs an HTTPS base URL without credentials, query, or fragment.");
    }
    if (!url.pathname.endsWith("/")) url.pathname += "/";
    return url;
  }

  private async getList<T>(url: URL, token: string): Promise<T[]> {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers: { Accept: "application/json", Authorization: `Token token=${token}` },
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new BadGatewayException("Could not reach Zammad. Try again shortly.");
    }
    if (response.status === 401 || response.status === 403) {
      throw new BadGatewayException("Zammad denied access. Ask IT to check the integration token and ticket permissions.");
    }
    if (response.status === 404) {
      throw new NotFoundException("The ticket or its conversation is unavailable in Zammad.");
    }
    if (!response.ok) throw new BadGatewayException("Zammad could not complete the request. Try again shortly.");

    const data: unknown = await response.json().catch(() => null);
    if (!Array.isArray(data)) throw new BadGatewayException("Zammad returned an unexpected response.");
    return data;
  }
}

function articleExcerpt(article: Article): string {
  const body = article.body ?? "";
  const text = article.content_type?.startsWith("text/html")
    ? convert(body, {
        wordwrap: false,
        selectors: [
          { selector: "a", options: { ignoreHref: true } },
          { selector: "blockquote", format: "block" },
          { selector: "img", format: "skip" },
          { selector: ".gmail_quote", format: "skip" },
          { selector: ".js-signatureMarker", format: "skip" },
        ],
      })
    : body;

  const lines = text
    .split(/^\s*(?:-{2,}\s*(?:Original|Forwarded) Message.*|On .+ wrote:|From:\s.+|--\s*)$/im)[0]
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith(">") && !/^(?:hi|hello|dear)\b.*[,!:]$/i.test(line));
  const signoff = lines.findIndex((line) => /^(?:thanks(?: and regards)?|thank you|(?:best|kind) regards|regards)[,.!]?$/i.test(line));
  const excerpt = (signoff < 0 ? lines : lines.slice(0, signoff)).join("\n");
  return excerpt.length > 650 ? excerpt.slice(0, 650).trimEnd() + "…" : excerpt;
}
