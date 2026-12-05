import { BadRequestException, Body, Controller, ForbiddenException, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";
import { requireGlobalAdmin } from "../admin/admin-access";
import { AuthenticatedRequest, JwtAuthGuard } from "../auth/jwt-auth.guard";
import { TableCatalogService } from "./table-catalog.service";

const keyPattern = /^[0-9a-f]{64}$/;

@Controller("table-catalog")
export class TableCatalogController {
  constructor(private readonly catalog: TableCatalogService) {}

  @Post("internal/:id/source")
  source(@Param("id", ParseUUIDPipe) id: string, @Headers("authorization") authorization?: string) {
    return this.catalog.source(id, authorization);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  list(@Req() request: AuthenticatedRequest) {
    requireGlobalAdmin(request);
    return this.catalog.list();
  }

  @Get("progress")
  @UseGuards(JwtAuthGuard)
  progress(@Req() request: AuthenticatedRequest) {
    requireGlobalAdmin(request);
    return { job: this.catalog.progress() };
  }

  @Post("classify-all")
  @HttpCode(202)
  @UseGuards(JwtAuthGuard)
  async classifyAll(@Req() request: AuthenticatedRequest, @Headers("x-jarvis-collection") header: string) {
    const actor = requireGlobalAdmin(request);
    if (header !== "1") throw new ForbiddenException();
    return { job: await this.catalog.startAll(actor) };
  }

  @Post("stop-all")
  @UseGuards(JwtAuthGuard)
  stopAll(@Req() request: AuthenticatedRequest, @Headers("x-jarvis-collection") header: string) {
    requireGlobalAdmin(request);
    if (header !== "1") throw new ForbiddenException();
    return { job: this.catalog.stopAll() };
  }

  @Post("classify")
  @UseGuards(JwtAuthGuard)
  classify(@Req() request: AuthenticatedRequest, @Headers("x-jarvis-collection") header: string, @Body() input: unknown) {
    const actor = requireGlobalAdmin(request);
    if (header !== "1") throw new ForbiddenException();
    const keys = (input as { keys?: unknown } | null)?.keys;
    if (!Array.isArray(keys) || keys.length < 1 || keys.length > 6 ||
        keys.some(key => typeof key !== "string" || !keyPattern.test(key)) || new Set(keys).size !== keys.length) {
      throw new BadRequestException("Select 1 to 6 distinct catalog objects.");
    }
    return this.catalog.classify(keys, actor);
  }

  @Post("review")
  @UseGuards(JwtAuthGuard)
  review(@Req() request: AuthenticatedRequest, @Headers("x-jarvis-collection") header: string, @Body() input: unknown) {
    const actor = requireGlobalAdmin(request);
    if (header !== "1") throw new ForbiddenException();
    const data = input as { key?: unknown; version?: unknown; tags?: unknown } | null;
    if (typeof data?.key !== "string" || !keyPattern.test(data.key) ||
        typeof data.version !== "number" || !Number.isSafeInteger(data.version) || data.version < 0 || data.version >= 2147483647) {
      throw new BadRequestException("Select a catalog object and a valid classification version.");
    }
    return this.catalog.review(data.key, data.version, data.tags, actor);
  }
}

