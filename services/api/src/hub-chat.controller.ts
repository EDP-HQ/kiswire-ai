import {
  BadRequestException, Controller, Headers, Post, Req, Res, ServiceUnavailableException,
  UnauthorizedException, UploadedFiles, UseGuards, UseInterceptors,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { FilesInterceptor } from "@nestjs/platform-express";
import type { ServerResponse } from "node:http";
import { AuthenticatedRequest, JwtAuthGuard } from "./auth/jwt-auth.guard";

interface Attachment { originalname: string; mimetype: string; buffer: Buffer }

@Controller("hub-chat")
@UseGuards(JwtAuthGuard)
export class HubChatController {
  constructor(private readonly config: ConfigService) {}

  @Post()
  @UseInterceptors(FilesInterceptor("files", 4, {
    limits: { fileSize: 4 * 1024 * 1024, files: 4, fields: 3, fieldSize: 12_000, parts: 7 },
  }))
  async chat(
    @Req() request: AuthenticatedRequest & { body?: Record<string, unknown> },
    @Res() reply: ServerResponse,
    @Headers("x-jarvis-composer") composer: string | undefined,
    @UploadedFiles() files: Attachment[] | undefined,
  ) {
    if (composer !== "1" || !request.body) throw new BadRequestException("Expected a Hub composer request");
    if (!request.sessionToken) throw new UnauthorizedException();

    const data = new FormData();
    for (const field of ["message", "division", "reference"]) {
      const value = request.body[field];
      if (typeof value === "string") data.set(field, value);
    }
    for (const file of files ?? []) {
      data.append("files", new Blob([Uint8Array.from(file.buffer)], { type: file.mimetype }), file.originalname);
    }

    const base = this.config.get<string>("OPENJARVIS_INTERNAL_URL") ?? "http://127.0.0.1:8000";
    try {
      const upstream = await fetch(new URL("/chat/attachments", base), {
        method: "POST",
        headers: { Authorization: `Bearer ${request.sessionToken}` },
        body: data,
        redirect: "error",
        signal: AbortSignal.timeout(310_000),
      });
      const result = await upstream.text();
      reply.writeHead(upstream.status, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(result);
    } catch {
      throw new ServiceUnavailableException("OpenJarvis could not complete the request");
    }
  }
}
