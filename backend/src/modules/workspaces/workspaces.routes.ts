import { WorkspaceRole } from '@prisma/client';
import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireWorkspace } from '../../middleware/role.middleware.js';
import { validateRequest } from '../../middleware/validate.middleware.js';
import {
  addMemberHandler,
  createWorkspaceHandler,
  getWorkspaceHandler,
  listMembersHandler,
  listWorkspacesHandler,
  removeMemberHandler,
  updateMemberRoleHandler,
} from './workspaces.controller.js';
import {
  addMemberSchema,
  createWorkspaceSchema,
  memberParamsSchema,
  updateMemberRoleSchema,
  workspaceIdParamSchema,
} from './workspaces.schemas.js';

const router = Router();

router.use(requireAuth);

router.get('/', (req, res, next) => {
  void listWorkspacesHandler(req, res).catch(next);
});

router.post('/', validateRequest({ body: createWorkspaceSchema }), (req, res, next) => {
  void createWorkspaceHandler(req, res).catch(next);
});

router.get(
  '/:workspaceId',
  validateRequest({ params: workspaceIdParamSchema }),
  requireWorkspace(),
  (req, res, next) => {
    void getWorkspaceHandler(req, res).catch(next);
  },
);

router.get(
  '/:workspaceId/members',
  validateRequest({ params: workspaceIdParamSchema }),
  requireWorkspace(),
  (req, res, next) => {
    void listMembersHandler(req, res).catch(next);
  },
);

router.post(
  '/:workspaceId/members',
  validateRequest({ params: workspaceIdParamSchema, body: addMemberSchema }),
  requireWorkspace([WorkspaceRole.ADMIN]),
  (req, res, next) => {
    void addMemberHandler(req, res).catch(next);
  },
);

router.patch(
  '/:workspaceId/members/:memberId',
  validateRequest({ params: memberParamsSchema, body: updateMemberRoleSchema }),
  requireWorkspace([WorkspaceRole.ADMIN]),
  (req, res, next) => {
    void updateMemberRoleHandler(req, res).catch(next);
  },
);

router.delete(
  '/:workspaceId/members/:memberId',
  validateRequest({ params: memberParamsSchema }),
  requireWorkspace([WorkspaceRole.ADMIN]),
  (req, res, next) => {
    void removeMemberHandler(req, res).catch(next);
  },
);

export const workspacesRouter = router;
