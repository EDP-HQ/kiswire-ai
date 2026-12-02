import { BadRequestException, Body, Controller, ForbiddenException, Get, Headers, Param, ParseIntPipe, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { requireGlobalAdmin } from "../admin/admin-access";
import { AuthenticatedRequest, JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CollectionService } from "./collection.service";
import { ColumnAccessService } from "./column-access.service";

class RequestColumnsDto {
  @IsInt() @Min(1) @Max(2147483647)
  objectId!: number;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(1024) @ArrayUnique() @IsInt({ each: true }) @Min(1, { each: true })
  columnIds!: number[];

  @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}

class ReviewColumnsDto {
  @IsIn(["approved", "rejected", "verified"])
  decision!: "approved" | "rejected" | "verified";
}

@Controller("collection-runs")
export class CollectionController {
  constructor(private readonly collection: CollectionService, private readonly columnAccess: ColumnAccessService) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  async list(@Req() request: AuthenticatedRequest) {
    requireGlobalAdmin(request);
    const [history, accessRequests] = await Promise.all([this.collection.list(), this.columnAccess.list()]);
    return { ...history, accessRequests };
  }

  @Get("objects")
  @UseGuards(JwtAuthGuard)
  objects(@Req() request: AuthenticatedRequest) {
    requireGlobalAdmin(request);
    return this.collection.objects();
  }

  @Get("objects/:id")
  @UseGuards(JwtAuthGuard)
  sampleAccess(@Req() request: AuthenticatedRequest, @Param("id", ParseIntPipe) id: number) {
    requireGlobalAdmin(request);
    if (id < 1 || id > 2147483647) throw new BadRequestException("Select a valid DB1 object.");
    return this.collection.sampleAccess(id);
  }

  @Post("access-requests")
  @UseGuards(JwtAuthGuard)
  requestColumns(@Req() request: AuthenticatedRequest, @Headers("x-jarvis-collection") header: string,
    @Body() body: RequestColumnsDto) {
    const userId = requireGlobalAdmin(request);
    if (header !== "1") throw new ForbiddenException();
    return this.columnAccess.submit(body.objectId, body.columnIds, body.reason?.trim() ?? "",
      { userId, name: request.user!.displayName });
  }

  @Post("access-requests/:id/review")
  @UseGuards(JwtAuthGuard)
  reviewColumns(@Req() request: AuthenticatedRequest, @Headers("x-jarvis-collection") header: string,
    @Param("id", new ParseUUIDPipe({ version: "4" })) id: string, @Body() body: ReviewColumnsDto) {
    const userId = requireGlobalAdmin(request);
    if (header !== "1") throw new ForbiddenException();
    return this.columnAccess.decide(id, body.decision, { userId, name: request.user!.displayName });
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  run(@Req() request: AuthenticatedRequest, @Headers("x-jarvis-collection") composer: string, @Body() body: unknown) {
    const actorId = requireGlobalAdmin(request);
    if (composer !== "1") throw new ForbiddenException();
    const input = body ?? {};
    if (typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(key => key !== "objectId")) {
      throw new BadRequestException("Select a valid DB1 object.");
    }
    const id = (input as { objectId?: unknown }).objectId;
    if (id !== undefined && (typeof id !== "number" || !Number.isInteger(id) || id < 1 || id > 2147483647)) {
      throw new BadRequestException("Select a valid DB1 object.");
    }
    return this.collection.run(actorId, request.user!.displayName, id);
  }

  @Post("internal/:id/source")
  source(@Param("id") id: string, @Headers("authorization") authorization?: string) {
    return this.collection.readSource(id, authorization);
  }

  @Post("internal/:id/summary-start")
  summaryStart(@Param("id") id: string, @Headers("authorization") authorization?: string) {
    return this.collection.startSummary(id, authorization);
  }
}
