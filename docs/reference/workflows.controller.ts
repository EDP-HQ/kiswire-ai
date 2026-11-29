// services/api/src/workflows/workflows.controller.ts
import {
  Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Put,
  Query, Req, UseGuards,
} from '@nestjs/common';
import { IsInt, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WorkflowsService } from './workflows.service';

// ---------- DTOs ----------
export class CreateWorkflowDto {
  @IsString() @MaxLength(50)  code: string;
  @IsString() @MaxLength(200) name: string;
  @IsOptional() @IsString()   description?: string;
  @IsInt()                    divisionId: number;
  @IsOptional() @IsInt()      factoryId?: number;
  @IsObject()                 definition: Record<string, any>;   // first draft (v1)
}

export class UpdateMetaDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() description?: string;
}

export class SaveVersionDto {
  @IsObject()               definition: Record<string, any>;
  @IsOptional() @IsString() changeNote?: string;
}

// ---------- Controller ----------
// req.user = { id, divisionId, roles: ['division_editor','division_approver','it_admin'] }
@UseGuards(JwtAuthGuard)
@Controller('workflows')
export class WorkflowsController {
  constructor(private readonly svc: WorkflowsService) {}

  // List. Normal users: own division. IT admin: all, or filter ?divisionId=
  @Get()
  list(@Req() req, @Query('divisionId') divisionId?: string,
       @Query('factoryId') factoryId?: string) {
    return this.svc.list(req.user, divisionId && +divisionId, factoryId && +factoryId);
  }

  // Create workflow + draft v1
  @Post()
  create(@Req() req, @Body() dto: CreateWorkflowDto) {
    return this.svc.create(req.user, dto);   // checks canEdit(user, dto.divisionId)
  }

  @Get(':id')
  get(@Req() req, @Param('id', ParseIntPipe) id: number) {
    return this.svc.get(req.user, id);       // returns metadata + published definition
  }

  // Edit metadata only (name/description)
  @Patch(':id')
  updateMeta(@Req() req, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateMetaDto) {
    return this.svc.updateMeta(req.user, id, dto);
  }

  // ----- Versions -----
  @Get(':id/versions')
  versions(@Req() req, @Param('id', ParseIntPipe) id: number) {
    return this.svc.listVersions(req.user, id);
  }

  @Get(':id/versions/:v')
  version(@Req() req, @Param('id', ParseIntPipe) id: number, @Param('v', ParseIntPipe) v: number) {
    return this.svc.getVersion(req.user, id, v);
  }

  // Start editing: creates a NEW draft (copy of published, or of body.definition)
  @Post(':id/versions')
  newDraft(@Req() req, @Param('id', ParseIntPipe) id: number, @Body() dto: SaveVersionDto) {
    return this.svc.newDraft(req.user, id, dto);
  }

  // Save changes to a draft only (published versions are immutable)
  @Put(':id/versions/:v')
  saveDraft(@Req() req, @Param('id', ParseIntPipe) id: number,
            @Param('v', ParseIntPipe) v: number, @Body() dto: SaveVersionDto) {
    return this.svc.saveDraft(req.user, id, v, dto);
  }

  @Post(':id/versions/:v/submit')
  submit(@Req() req, @Param('id', ParseIntPipe) id: number, @Param('v', ParseIntPipe) v: number) {
    return this.svc.submit(req.user, id, v);          // draft -> pending_approval
  }

  @Post(':id/versions/:v/publish')
  publish(@Req() req, @Param('id', ParseIntPipe) id: number, @Param('v', ParseIntPipe) v: number) {
    return this.svc.publish(req.user, id, v);         // approver only; old -> superseded
  }

  // Rollback = publish an older version as a NEW version (keeps history)
  @Post(':id/rollback/:v')
  rollback(@Req() req, @Param('id', ParseIntPipe) id: number, @Param('v', ParseIntPipe) v: number) {
    return this.svc.rollback(req.user, id, v);
  }

  @Delete(':id')                                       // soft delete -> status = 'archived'
  archive(@Req() req, @Param('id', ParseIntPipe) id: number) {
    return this.svc.archive(req.user, id);
  }
}

// ---------- Permission rules (inside WorkflowsService) ----------
// canView(user, wf) : user.roles has 'it_admin'  OR  wf.division_id === user.divisionId
// canEdit(user, wf) : wf.division_id === user.divisionId AND role 'division_editor'
//                     OR role 'cross_division_editor' (the "edit other divisions" UI)
// canPublish(user, wf): role 'division_approver' for that division  OR  'it_admin'
// Every mutating call writes a row to workflow_audit.
//
// ---------- Service logic to remember ----------
// newDraft : version_no = MAX(version_no)+1, status='draft'; block if a draft already exists
// publish  : in ONE SQL transaction ->
//            set old published -> 'superseded'; set this -> 'published';
//            UPDATE workflows SET current_version = v
// OpenJarvis reads: GET /workflows/:id  (published definition only, never drafts)
