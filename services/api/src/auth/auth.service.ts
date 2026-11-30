import { Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { compare } from "bcryptjs";
import { DbService } from "../db/db.service";
import { SESSION_TTL_SECONDS } from "./auth.constants";

interface RoleScope {
  role: string;
  divisionId: number | null;
  factoryId: number | null;
}

type Account = Pick<UserSession, "sub" | "username" | "divisionId" | "divisionCode" | "factoryId">;

export interface UserSession {
  sub: number;
  username: string;
  divisionId: number | null;
  divisionCode: string | null;
  factoryId: number | null;
  roles: string[];
  scopes: RoleScope[];
}

@Injectable()
export class AuthService {
  constructor(private readonly db: DbService, private readonly jwt: JwtService) {}

  async login(username: string, password: string) {
    const loginName = username.trim();
    if (!loginName || Buffer.byteLength(password) > 72) {
      throw new UnauthorizedException("Invalid user or password");
    }

    const result = await (await this.db.ksb).request().query<{
      username: string;
      displayName: string | null;
      hash: string | null;
    }>`
      SELECT RTRIM(USERID) AS username, RTRIM(USERNAME) AS displayName,
             RTRIM([PASSWORD]) AS hash
      FROM dbo.TBLZUSER
      WHERE USERID = ${loginName} AND ISACTIVE = 1
    `;
    const credential = result.recordset[0];
    if (!credential?.hash || !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(credential.hash) ||
        !(await compare(password, credential.hash).catch(() => false))) {
      throw new UnauthorizedException("Invalid user or password");
    }

    const canonicalName = credential.username;
    const displayName = (credential.displayName || canonicalName).slice(0, 200);
    const accounts = await this.db.transaction((transaction) => transaction.request().query<{ id: number }>`
      IF NOT EXISTS (SELECT 1 FROM dbo.users WITH (UPDLOCK, HOLDLOCK) WHERE username = ${canonicalName})
        INSERT INTO dbo.users (username, display_name) VALUES (${canonicalName}, ${displayName});

      SELECT id FROM dbo.users WHERE username = ${canonicalName};
    `);
    const user = await this.getSession(accounts.recordset[0].id);
    return { accessToken: await this.jwt.signAsync(user, { expiresIn: SESSION_TTL_SECONDS }), user };
  }

  async authenticate(token: string): Promise<UserSession> {
    const payload = await this.jwt.verifyAsync<{ sub: number }>(token).catch(() => null);
    const subject = payload?.sub;
    if (typeof subject !== "number" || !Number.isInteger(subject) || subject <= 0 || subject > 2147483647) {
      throw new UnauthorizedException();
    }
    return this.getSession(subject);
  }

  private async getSession(id: number): Promise<UserSession> {
    const result = await (await this.db.jarvis).request().query<Account & {
      role: string | null;
      scopeDivisionId: number | null;
      scopeFactoryId: number | null;
    }>`
      SELECT u.id AS sub, u.username, u.home_factory_id AS factoryId,
             u.home_division_id AS divisionId, d.code AS divisionCode,
             r.code AS role, ur.division_id AS scopeDivisionId, ur.factory_id AS scopeFactoryId
      FROM dbo.users u
      LEFT JOIN dbo.divisions d ON d.id = u.home_division_id
      LEFT JOIN dbo.user_roles ur ON ur.user_id = u.id
      LEFT JOIN dbo.roles r ON r.id = ur.role_id
      WHERE u.id = ${id} AND u.is_active = 1
    `;
    if (result.recordset.length === 0) throw new UnauthorizedException("Account disabled or missing");

    const { sub, username, factoryId, divisionId, divisionCode } = result.recordset[0];
    const scopes = result.recordset.flatMap((row) => row.role ? [{
      role: row.role,
      divisionId: row.scopeDivisionId,
      factoryId: row.scopeFactoryId,
    }] : []);
    return {
      sub, username, factoryId, divisionId, divisionCode,
      scopes,
      roles: [...new Set(scopes.map((scope) => scope.role))],
    };
  }
}
