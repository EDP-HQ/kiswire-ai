// ============================================================
// services/api/src/auth/  (NestJS)   npm i mssql @nestjs/jwt bcryptjs
// Login = KSB.dbo.TBLZUSER (credentials)
// Roles / factory / division = JARVIS_DB
// ============================================================

// ---------- 0. One-time SQL in JARVIS_DB ----------
/*
ALTER TABLE users ADD
  ext_source   NVARCHAR(20) NULL,      -- 'KSB'
  ext_user_id  NVARCHAR(100) NULL;     -- value from TBLZUSER (user id column)
CREATE UNIQUE INDEX ux_users_ext ON users(ext_source, ext_user_id)
  WHERE ext_user_id IS NOT NULL;

-- first IT admin (do once by hand):
-- INSERT INTO user_roles(user_id, role_id) SELECT u.id, r.id
--   FROM users u, roles r WHERE u.username='YOURID' AND r.code='it_admin';
*/

// ---------- 1. db.service.ts : two connection pools ----------
import { Injectable, OnModuleInit } from '@nestjs/common';
import * as sql from 'mssql';

@Injectable()
export class DbService implements OnModuleInit {
  ksb!: sql.ConnectionPool;      // KSB database (login only, READ-ONLY account)
  jarvis!: sql.ConnectionPool;   // JARVIS_DB

  async onModuleInit() {
    this.ksb = await new sql.ConnectionPool({
      server: process.env.KSB_SERVER!, database: 'KSB',
      user: process.env.KSB_USER!, password: process.env.KSB_PASS!,
      options: { encrypt: false, trustServerCertificate: true },
    }).connect();
    this.jarvis = await new sql.ConnectionPool({
      server: process.env.JARVIS_SERVER!, database: 'JARVIS_DB',
      user: process.env.JARVIS_USER!, password: process.env.JARVIS_PASS!,
      options: { encrypt: false, trustServerCertificate: true },
    }).connect();
  }
}

// ---------- 2. auth.service.ts ----------
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';

// !! ADJUST to real TBLZUSER columns and password format !!
const COL = { id: 'USERID', name: 'USERNAME', pass: 'PASSWORD', active: 'ISACTIVE' };

@Injectable()
export class AuthService {
  constructor(private db: DbService, private jwt: JwtService) {}

  private async verifyPassword(input: string, stored: string) {
    if (stored?.startsWith('$2')) return bcrypt.compare(input, stored); // bcrypt
    // Legacy formats: plain text / MD5 / SHA. Replace with the real one.
    return input === stored;   // TEMPORARY - plain text is NOT safe
  }

  async login(username: string, password: string) {
    // 1) Authenticate against KSB.dbo.TBLZUSER (parameterised, never concatenate)
    const r = await this.db.ksb.request()
      .input('u', sql.NVarChar, username)
      .query(`SELECT ${COL.id} AS id, ${COL.name} AS name, ${COL.pass} AS pass
              FROM dbo.TBLZUSER WHERE ${COL.id} = @u AND ${COL.active} = 1`);
    const row = r.recordset[0];
    if (!row || !(await this.verifyPassword(password, row.pass)))
      throw new UnauthorizedException('Invalid user or password');

    // 2) Find or auto-create the user in JARVIS_DB (no roles until IT grants them)
    let u = (await this.db.jarvis.request()
      .input('x', sql.NVarChar, String(row.id))
      .query(`SELECT * FROM users WHERE ext_source='KSB' AND ext_user_id=@x`)).recordset[0];

    if (!u) {
      u = (await this.db.jarvis.request()
        .input('x', sql.NVarChar, String(row.id))
        .input('n', sql.NVarChar, row.name ?? String(row.id))
        .query(`INSERT INTO users(username, display_name, ext_source, ext_user_id)
                OUTPUT INSERTED.* VALUES (@x, @n, 'KSB', @x)`)).recordset[0];
    }
    if (!u.is_active) throw new UnauthorizedException('Account disabled');

    // 3) Load scoped roles from JARVIS_DB
    const roles = (await this.db.jarvis.request()
      .input('uid', sql.Int, u.id)
      .query(`SELECT r.code role, ur.division_id divisionId, ur.factory_id factoryId
              FROM user_roles ur JOIN roles r ON r.id = ur.role_id
              WHERE ur.user_id = @uid`)).recordset;

    // 4) Issue JWT (same shape the workflow controller expects)
    const payload = {
      sub: u.id, username: u.username,
      divisionId: u.home_division_id, factoryId: u.home_factory_id,
      roles: roles.map(x => x.role),   // simple check
      scopes: roles,                   // full scope detail
    };
    return { accessToken: await this.jwt.signAsync(payload, { expiresIn: '8h' }), user: payload };
  }
}

// ---------- 3. auth.controller.ts ----------
import { Body, Controller, Post } from '@nestjs/common';

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}
  @Post('login')                       // POST :9000/auth/login  {username, password}
  login(@Body() b: { username: string; password: string }) {
    return this.auth.login(b.username, b.password);
  }
}
// Every Next.js app (4000–4006 or 4099) calls this, stores the token in an httpOnly cookie,
// and its middleware redirects to the login app (4000) when there is no valid token.

// ---------- 4. admin-users.controller.ts : set roles/factory/division ----------
import { Delete, Get, Param, ParseIntPipe, Put, Req, UseGuards, ForbiddenException } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('admin/users')
export class AdminUsersController {
  constructor(private db: DbService) {}

  private only_it(req: any) {
    if (!req.user.roles.includes('it_admin')) throw new ForbiddenException();
  }

  @Get()                                           // list users + their roles
  async list(@Req() req) {
    this.only_it(req);
    return (await this.db.jarvis.request().query(
      `SELECT u.id, u.username, u.display_name, u.home_factory_id, u.home_division_id, u.is_active
       FROM users u ORDER BY u.username`)).recordset;
  }

  // Update home factory / division / active flag
  @Put(':id/home')
  async setHome(@Req() req, @Param('id', ParseIntPipe) id: number,
                @Body() b: { factoryId?: number; divisionId?: number; isActive?: boolean }) {
    this.only_it(req);
    await this.db.jarvis.request()
      .input('id', sql.Int, id)
      .input('f', sql.Int, b.factoryId ?? null)
      .input('d', sql.Int, b.divisionId ?? null)
      .input('a', sql.Bit, b.isActive ?? true)
      .query(`UPDATE users SET home_factory_id=@f, home_division_id=@d, is_active=@a WHERE id=@id`);
    await this.audit(req.user.sub, 'user_home', id, 'update');
    return { ok: true };
  }

  // Grant a role in a scope (division/factory NULL = all)
  @Post(':id/roles')
  async grant(@Req() req, @Param('id', ParseIntPipe) id: number,
              @Body() b: { roleCode: string; divisionId?: number; factoryId?: number }) {
    this.only_it(req);
    await this.db.jarvis.request()
      .input('u', sql.Int, id).input('rc', sql.NVarChar, b.roleCode)
      .input('d', sql.Int, b.divisionId ?? null).input('f', sql.Int, b.factoryId ?? null)
      .input('by', sql.Int, req.user.sub)
      .query(`INSERT INTO user_roles(user_id, role_id, division_id, factory_id, granted_by)
              SELECT @u, id, @d, @f, @by FROM roles WHERE code=@rc`);
    await this.audit(req.user.sub, 'user_role', id, 'grant');
    return { ok: true };
  }

  @Delete(':id/roles/:roleRowId')                  // revoke one grant
  async revoke(@Req() req, @Param('id', ParseIntPipe) id: number,
               @Param('roleRowId', ParseIntPipe) rid: number) {
    this.only_it(req);
    await this.db.jarvis.request().input('rid', sql.Int, rid).input('u', sql.Int, id)
      .query(`DELETE FROM user_roles WHERE id=@rid AND user_id=@u`);
    await this.audit(req.user.sub, 'user_role', id, 'revoke');
    return { ok: true };
  }

  private audit(actor: number, entity: string, entityId: number, action: string) {
    return this.db.jarvis.request()
      .input('a', sql.Int, actor).input('e', sql.NVarChar, entity)
      .input('i', sql.NVarChar, String(entityId)).input('ac', sql.NVarChar, action)
      .query(`INSERT INTO audit_log(user_id, entity, entity_id, action) VALUES(@a,@e,@i,@ac)`);
  }
}
// Note: add Post to the '@nestjs/common' import above when splitting into real files.
