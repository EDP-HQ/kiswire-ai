import { BadRequestException, Body, Controller, ForbiddenException, Get, Headers, Param, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";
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

  @Post("classify")
  @UseGuards(JwtAuthGuard)
  classify(@Req() request: AuthenticatedRequest, @Headers("x-jarvis-collection") header: string, @Body() input: unknown) {
    const actor = requireGlobalAdmin(request);
    if (header !== "1") throw new ForbiddenException();
    const keys = (input as { keys?: unknown } | null)?.keys;
    if (!Array.isArray(keys) || keys.length < 1 || keys.length > 6 ||
        keys.some(key => typeof key !== "string" || !keyPattern.test(key)) || new Set(keys).size !== keys.length) {
      throw new BadRequestException("Select 1 to 6 distinct catalog tables.");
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
        typeof data.version !== "number" || !Number.isSafeInteger(data.version) || data.version < 1 || data.version >= 2147483647) {
      throw new BadRequestException("Select a saved catalog draft.");
    }
    return this.catalog.review(data.key, data.version, data.tags, actor);
  }
}

