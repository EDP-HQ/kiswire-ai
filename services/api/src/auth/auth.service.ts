import { ConflictException, Injectable, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { createHash, timingSafeEqual } from "node:crypto";
import { DbService } from "../db/db.service";
import { SESSION_TTL_SECONDS } from "./auth.constants";

interface RoleScope {
  role: string;
  divisionId: number | null;
  factoryId: number | null;
}

type Account = Omit<UserSession, "roles" | "scopes">;
type FactoryIdentity = { groupId: string; userId: string; displayName: string | null };

export interface UserSession {
  sub: number;
  username: string;
  displayName: string;
  groupId: string | null;
  userId: string | null;
  divisionId: number | null;
  divisionCode: string | null;
  factoryId: number | null;
  roles: string[];
  scopes: RoleScope[];
}

@Injectable()
export class AuthService {
  constructor(private readonly db: DbService, private readonly jwt: JwtService) {}

  async factoryGroups() {
    const result = await (await this.db.jarvis).request().query<{ id: string; name: string }>`
      SELECT sign_in_group_id AS id, name
      FROM dbo.factories
      WHERE is_active = 1 AND sign_in_group_id IS NOT NULL
      ORDER BY name, sign_in_group_id;
    `;
    return result.recordset;
  }

  async login(groupId: string, userId: string, password: string) {
    const loginGroup = groupId.trim();
    const loginUser = userId.trim();
    if (!loginGroup || !loginUser) {
      throw new UnauthorizedException("Invalid user or password");
    }

    const result = await (await this.db.ksb).request().query<FactoryIdentity & { password: string | null }>`
      SELECT RTRIM(GroupID) AS groupId, RTRIM(UserID) AS userId,
             RTRIM(UserName) AS displayName, PWord AS password
      FROM dbo.tblZUser
      WHERE GroupID = ${loginGroup} AND UserID = ${loginUser} AND UseYN = 'Y'
    `;
    const credential = result.recordset[0];
    const storedDigest = sha256(credential?.password ?? "");
    const passwordMatches = timingSafeEqual(sha256(password), storedDigest);
    if (!credential?.password || !passwordMatches) {
      throw new UnauthorizedException("Invalid user or password");
    }

    const account = await this.ensureFactoryAccount(credential);
    const user = await this.getSession(account.id);
    return { accessToken: await this.jwt.signAsync(user, { expiresIn: SESSION_TTL_SECONDS }), user };
  }

  async addFactoryAccount(groupId: string, userId: string, actorId: number) {
    const result = await (await this.db.ksb).request().query<FactoryIdentity>`
      SELECT TOP (2) RTRIM(GroupID) AS groupId, RTRIM(UserID) AS userId, RTRIM(UserName) AS displayName
      FROM dbo.tblZUser
      WHERE GroupID = ${groupId} AND UserID = ${userId} AND UseYN = 'Y';
    `;
    if (result.recordset.length === 0) throw new NotFoundException("No active factory user matched that Group ID and User ID.");
    if (result.recordset.length !== 1) throw new ConflictException("Multiple active factory records matched that identity.");
    return this.ensureFactoryAccount(result.recordset[0], actorId);
  }

  private ensureFactoryAccount(identity: FactoryIdentity, actorId?: number) {
    const identityKey = sha256(JSON.stringify([identity.groupId, identity.userId]));
    const username = `ksb:${identity.groupId}:${identity.userId}:${identityKey.toString("hex")}`;
    const displayName = identity.displayName || identity.userId;
    return this.db.transaction(async transaction => {
      const accounts = await transaction.request().query<{ id: number; created: boolean }>`
      SET NOCOUNT ON;
      DECLARE @userId int;
      DECLARE @created bit;
      SET @created = 0;
      SELECT @userId = jarvis_user_id FROM dbo.user_identities WITH (UPDLOCK, HOLDLOCK)
      WHERE identity_key = ${identityKey};

      IF @userId IS NULL
      BEGIN
        INSERT INTO dbo.users (username, display_name) VALUES (${username}, ${displayName});
        SET @userId = CONVERT(int, SCOPE_IDENTITY());
        INSERT INTO dbo.user_identities (identity_key, jarvis_user_id, group_id, user_id)
        VALUES (${identityKey}, @userId, ${identity.groupId}, ${identity.userId});
        SET @created = 1;
      END;

      SELECT @userId AS id, @created AS created;
      `;
      const account = accounts.recordset[0];
      if (account.created && actorId !== undefined) await this.db.audit(transaction, actorId, "user", account.id, "create");
      return account;
    });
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
      SELECT u.id AS sub, u.username, u.display_name AS displayName,
             ui.group_id AS groupId, ui.user_id AS userId, u.home_factory_id AS factoryId,
             u.home_division_id AS divisionId, d.code AS divisionCode,
             r.code AS role, ur.division_id AS scopeDivisionId, ur.factory_id AS scopeFactoryId
      FROM dbo.users u
      LEFT JOIN dbo.user_identities ui ON ui.jarvis_user_id = u.id
      LEFT JOIN dbo.divisions d ON d.id = u.home_division_id
      LEFT JOIN dbo.user_roles ur ON ur.user_id = u.id
      LEFT JOIN dbo.roles r ON r.id = ur.role_id
      WHERE u.id = ${id} AND u.is_active = 1
    `;
    if (result.recordset.length === 0) throw new UnauthorizedException("Account disabled or missing");

    const { role, scopeDivisionId, scopeFactoryId, ...account } = result.recordset[0];
    const scopes = result.recordset.flatMap((row) => row.role ? [{
      role: row.role,
      divisionId: row.scopeDivisionId,
      factoryId: row.scopeFactoryId,
    }] : []);
    return {
      ...account,
      scopes,
      roles: [...new Set(scopes.map((scope) => scope.role))],
    };
  }
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}
