export {
  findTenantById,
  findTenantBySlug,
  insertTenant,
  updateTenant,
  deleteTenant,
  listTenants,
} from './tenant-queries.js';

export {
  findUserById,
  findUserByEmail,
  insertUser,
  updateUser,
  deleteUser,
  listUsersByTenant,
  countUsersByTenant,
} from './user-queries.js';

export {
  findSessionById,
  findActiveSessionsByUser,
  insertSession,
  updateSession,
  deleteSession,
  deleteAllSessionsByUser,
} from './session-queries.js';

export {
  findRefreshTokenById,
  findRefreshTokenByHash,
  insertRefreshToken,
  revokeRefreshToken,
  revokeTokenFamily,
  revokeAllTokensByUser,
} from './refresh-token-queries.js';

export {
  findClientAppById,
  findClientAppsByTenant,
  findClientAppByTenantAndId,
  insertClientApp,
  updateClientApp,
  deleteClientApp,
} from './client-app-queries.js';

export { insertAuditLog, listAuditLogsByTenant, listAuditLogsByUser } from './audit-log-queries.js';

export {
  findCredentialById,
  findCredentialsByUserAndType,
  insertCredential,
  updateCredential,
  deleteCredential,
} from './credential-queries.js';

export {
  findRoleById,
  findRolesByTenant,
  insertRole,
  updateRole,
  deleteRole,
  assignRoleToUser,
  removeRoleFromUser,
  findRolesByUser,
  assignPermissionToRole,
  removePermissionFromRole,
  findPermissionsByRole,
  insertPermission,
} from './role-queries.js';

export {
  countAllUsers,
  countAllClients,
  countAllRoles,
  countAllSessions,
  countAllTenants,
  listAllUsers,
  findClientWithTenant,
  listAllClients,
} from './platform-queries.js';

export {
  findFederatedIdentityByProviderSubject,
  findFederatedIdentitiesByEmail,
  findFederatedIdentitiesByUser,
  insertFederatedIdentity,
  updateFederatedIdentity,
  deleteFederatedIdentity,
} from './federated-identity-queries.js';
