import { ForbiddenException } from "@nestjs/common";
import { AuthenticatedRequest } from "../auth/jwt-auth.guard";

export function requireGlobalAdmin(request: AuthenticatedRequest): number {
  const user = request.user;
  if (!user?.scopes.some((scope) => scope.role === "it_admin" &&
      scope.divisionId === null && scope.factoryId === null)) {
    throw new ForbiddenException();
  }
  return user.sub;
}
