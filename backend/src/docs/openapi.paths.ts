const errorRef = { $ref: '#/components/schemas/ErrorEnvelope' };
const wsHeader = { $ref: '#/components/parameters/WorkspaceIdHeader' };
const bearerAuth = [{ BearerAuth: [] }];

function jsonResponse(description: string, schema: Record<string, unknown>) {
  return {
    description,
    content: {
      'application/json': { schema },
    },
  };
}

function successEnvelope(dataSchema: Record<string, unknown>) {
  return {
    type: 'object',
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: dataSchema,
    },
  };
}

const stdErrors = {
  '400': jsonResponse('Validation or malformed input error', errorRef),
  '401': jsonResponse('Missing or invalid JWT token', errorRef),
  '403': jsonResponse('Insufficient workspace role or cross-workspace denial', errorRef),
  '404': jsonResponse('Resource not found in workspace', errorRef),
};

export const openApiPaths: Record<string, Record<string, unknown>> = {
  '/api/health': {
    get: {
      tags: ['System'],
      summary: 'Application and PostgreSQL health check',
      responses: {
        '200': jsonResponse('Service and database healthy', {
          $ref: '#/components/schemas/HealthResponse',
        }),
        '503': jsonResponse('Database degraded', {
          $ref: '#/components/schemas/HealthResponse',
        }),
      },
    },
  },
  '/api/auth/register': {
    post: {
      tags: ['Auth'],
      summary: 'Register a new user (Argon2id) and default workspace',
      description: 'Rate limited via authRateLimiter. Never exposes password hashes.',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['name', 'email', 'password'],
              additionalProperties: false,
              properties: {
                name: { type: 'string', minLength: 2, maxLength: 100 },
                email: { type: 'string', format: 'email', maxLength: 255 },
                password: { type: 'string', minLength: 8, maxLength: 128 },
                workspaceName: { type: 'string', minLength: 2, maxLength: 100 },
              },
            },
          },
        },
      },
      responses: {
        '201': jsonResponse(
          'Registered and authenticated',
          successEnvelope({ $ref: '#/components/schemas/AuthSuccessData' }),
        ),
        '400': stdErrors['400'],
        '409': jsonResponse('Email already registered', errorRef),
        '429': jsonResponse('Auth rate limit exceeded', errorRef),
      },
    },
  },
  '/api/auth/login': {
    post: {
      tags: ['Auth'],
      summary: 'Authenticate credentials and issue JWT',
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['email', 'password'],
              additionalProperties: false,
              properties: {
                email: { type: 'string', format: 'email' },
                password: { type: 'string', minLength: 1, maxLength: 128 },
              },
            },
          },
        },
      },
      responses: {
        '200': jsonResponse(
          'Authenticated',
          successEnvelope({ $ref: '#/components/schemas/AuthSuccessData' }),
        ),
        '401': jsonResponse('Invalid credentials', errorRef),
        '429': jsonResponse('Auth rate limit exceeded', errorRef),
      },
    },
  },
  '/api/auth/me': {
    get: {
      tags: ['Auth'],
      summary: 'Get authenticated user profile and workspace memberships',
      security: bearerAuth,
      responses: {
        '200': jsonResponse('Authenticated profile', successEnvelope({ type: 'object' })),
        '401': stdErrors['401'],
      },
    },
  },
  '/api/workspaces': {
    get: {
      tags: ['Workspaces'],
      summary: 'List workspaces the authenticated user belongs to',
      security: bearerAuth,
      responses: {
        '200': jsonResponse(
          'Workspace list',
          successEnvelope({ type: 'array', items: { type: 'object' } }),
        ),
        '401': stdErrors['401'],
      },
    },
    post: {
      tags: ['Workspaces'],
      summary: 'Create a new workspace (creator assigned ADMIN)',
      security: bearerAuth,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['name'],
              additionalProperties: false,
              properties: { name: { type: 'string', minLength: 2, maxLength: 100 } },
            },
          },
        },
      },
      responses: {
        '201': jsonResponse('Workspace created', successEnvelope({ type: 'object' })),
        '400': stdErrors['400'],
        '401': stdErrors['401'],
      },
    },
  },
  '/api/workspaces/{workspaceId}': {
    get: {
      tags: ['Workspaces'],
      summary: 'Get workspace detail and policy summary (workspace members)',
      security: bearerAuth,
      parameters: [
        {
          name: 'workspaceId',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      responses: {
        '200': jsonResponse('Workspace detail', successEnvelope({ type: 'object' })),
        '401': stdErrors['401'],
        '403': stdErrors['403'],
      },
    },
  },
  '/api/workspaces/{workspaceId}/members': {
    get: {
      tags: ['Workspaces'],
      summary: 'List workspace members',
      security: bearerAuth,
      parameters: [
        {
          name: 'workspaceId',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      responses: {
        '200': jsonResponse(
          'Members',
          successEnvelope({ type: 'array', items: { type: 'object' } }),
        ),
        '403': stdErrors['403'],
      },
    },
    post: {
      tags: ['Workspaces'],
      summary: 'Add an existing user to workspace (ADMIN only)',
      security: bearerAuth,
      parameters: [
        {
          name: 'workspaceId',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['email', 'role'],
              additionalProperties: false,
              properties: {
                email: { type: 'string', format: 'email' },
                role: { $ref: '#/components/schemas/WorkspaceRole' },
              },
            },
          },
        },
      },
      responses: {
        '201': jsonResponse('Member added', successEnvelope({ type: 'object' })),
        '403': stdErrors['403'],
        '404': stdErrors['404'],
        '409': jsonResponse('User already a member', errorRef),
      },
    },
  },
  '/api/workspaces/{workspaceId}/members/{memberId}': {
    patch: {
      tags: ['Workspaces'],
      summary: 'Update workspace member role (ADMIN only; cannot demote last ADMIN)',
      security: bearerAuth,
      parameters: [
        {
          name: 'workspaceId',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
        {
          name: 'memberId',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['role'],
              additionalProperties: false,
              properties: { role: { $ref: '#/components/schemas/WorkspaceRole' } },
            },
          },
        },
      },
      responses: {
        '200': jsonResponse('Member role updated', successEnvelope({ type: 'object' })),
        '400': jsonResponse('Last admin protection (LAST_ADMIN_REQUIRED)', errorRef),
        '403': stdErrors['403'],
      },
    },
    delete: {
      tags: ['Workspaces'],
      summary: 'Remove workspace member (ADMIN only; cannot remove last ADMIN)',
      security: bearerAuth,
      parameters: [
        {
          name: 'workspaceId',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
        {
          name: 'memberId',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      responses: {
        '200': jsonResponse('Member removed', successEnvelope({ type: 'object' })),
        '400': jsonResponse('Last admin protection (LAST_ADMIN_REQUIRED)', errorRef),
        '403': stdErrors['403'],
      },
    },
  },
  '/api/policies': {
    get: {
      tags: ['Policies'],
      summary: 'Get persisted WorkspacePolicy',
      security: bearerAuth,
      parameters: [wsHeader],
      responses: {
        '200': jsonResponse(
          'Workspace policy',
          successEnvelope({ $ref: '#/components/schemas/WorkspacePolicy' }),
        ),
        '401': stdErrors['401'],
        '403': stdErrors['403'],
      },
    },
    put: {
      tags: ['Policies'],
      summary: 'Update WorkspacePolicy (ADMIN only; increments version & records audit event)',
      security: bearerAuth,
      parameters: [wsHeader],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['maxSinglePaymentLimit', 'requireApprovalAbove'],
              additionalProperties: false,
              properties: {
                maxSinglePaymentLimit: { type: 'string' },
                requireApprovalAbove: { type: 'string' },
                autoApproveLimit: { type: 'string', default: '0' },
                allowSelfApproval: { type: 'boolean', default: false },
                requireApprovedVendor: { type: 'boolean', default: true },
                requireCompleteExtraction: { type: 'boolean', default: true },
                minApprovers: { type: 'integer', minimum: 1, maximum: 10, default: 1 },
                allowedCurrencies: { type: 'array', items: { type: 'string' }, nullable: true },
                allowedAssetCodes: { type: 'array', items: { type: 'string' }, nullable: true },
              },
            },
          },
        },
      },
      responses: {
        '200': jsonResponse(
          'Updated policy',
          successEnvelope({ $ref: '#/components/schemas/WorkspacePolicy' }),
        ),
        '400': stdErrors['400'],
        '403': stdErrors['403'],
      },
    },
    patch: {
      tags: ['Policies'],
      summary: 'Update WorkspacePolicy alias (ADMIN only)',
      security: bearerAuth,
      parameters: [wsHeader],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['maxSinglePaymentLimit', 'requireApprovalAbove'],
              additionalProperties: false,
              properties: {
                maxSinglePaymentLimit: { type: 'string' },
                requireApprovalAbove: { type: 'string' },
                autoApproveLimit: { type: 'string' },
                allowSelfApproval: { type: 'boolean' },
                requireApprovedVendor: { type: 'boolean' },
                requireCompleteExtraction: { type: 'boolean' },
                minApprovers: { type: 'integer', minimum: 1, maximum: 10 },
                allowedCurrencies: { type: 'array', items: { type: 'string' }, nullable: true },
                allowedAssetCodes: { type: 'array', items: { type: 'string' }, nullable: true },
              },
            },
          },
        },
      },
      responses: {
        '200': jsonResponse(
          'Updated policy',
          successEnvelope({ $ref: '#/components/schemas/WorkspacePolicy' }),
        ),
        '400': stdErrors['400'],
        '403': stdErrors['403'],
      },
    },
  },
  '/api/vendors': {
    get: {
      tags: ['Vendors'],
      summary: 'List workspace vendors (capped at 200)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'isApproved', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
        { name: 'search', in: 'query', schema: { type: 'string', maxLength: 100 } },
      ],
      responses: {
        '200': jsonResponse(
          'Vendors list',
          successEnvelope({ type: 'array', items: { $ref: '#/components/schemas/Vendor' } }),
        ),
        '403': stdErrors['403'],
      },
    },
    post: {
      tags: ['Vendors'],
      summary: 'Create vendor (ADMIN, REQUESTER; validates Stellar StrKey; starts unapproved)',
      security: bearerAuth,
      parameters: [wsHeader],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['name', 'walletAddress'],
              additionalProperties: false,
              properties: {
                name: { type: 'string', minLength: 2, maxLength: 120 },
                email: { type: 'string', format: 'email' },
                contactDetails: { type: 'string', maxLength: 500 },
                walletAddress: { type: 'string', description: 'Valid Stellar G... public key' },
              },
            },
          },
        },
      },
      responses: {
        '201': jsonResponse(
          'Vendor created',
          successEnvelope({ $ref: '#/components/schemas/Vendor' }),
        ),
        '400': stdErrors['400'],
        '403': stdErrors['403'],
        '409': jsonResponse('Wallet already registered in workspace', errorRef),
      },
    },
  },
  '/api/vendors/{id}': {
    get: {
      tags: ['Vendors'],
      summary: 'Get vendor by ID',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': jsonResponse(
          'Vendor detail',
          successEnvelope({ $ref: '#/components/schemas/Vendor' }),
        ),
        '404': stdErrors['404'],
      },
    },
    patch: {
      tags: ['Vendors'],
      summary: 'Update vendor (isApproved & walletAddress restricted to ADMIN)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              additionalProperties: false,
              properties: {
                name: { type: 'string', minLength: 2, maxLength: 120 },
                email: { type: 'string', format: 'email', nullable: true },
                contactDetails: { type: 'string', maxLength: 500, nullable: true },
                walletAddress: { type: 'string' },
                isApproved: { type: 'boolean' },
              },
            },
          },
        },
      },
      responses: {
        '200': jsonResponse(
          'Updated vendor',
          successEnvelope({ $ref: '#/components/schemas/Vendor' }),
        ),
        '403': stdErrors['403'],
        '404': stdErrors['404'],
      },
    },
    delete: {
      tags: ['Vendors'],
      summary: 'Delete unused vendor (ADMIN only)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': jsonResponse('Vendor deleted', successEnvelope({ type: 'object' })),
        '403': stdErrors['403'],
        '409': jsonResponse('Vendor referenced by invoices', errorRef),
      },
    },
  },
  '/api/invoices': {
    get: {
      tags: ['Invoices'],
      summary: 'List workspace invoices (capped at 200)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/InvoiceStatus' } },
        { name: 'vendorId', in: 'query', schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': jsonResponse(
          'Invoice list',
          successEnvelope({ type: 'array', items: { $ref: '#/components/schemas/Invoice' } }),
        ),
        '403': stdErrors['403'],
      },
    },
    post: {
      tags: ['Invoices'],
      summary: 'Create invoice in DRAFT (ADMIN, REQUESTER; enforces SHA-256 duplicate fingerprint)',
      security: bearerAuth,
      parameters: [wsHeader],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              additionalProperties: false,
              properties: {
                vendorId: { type: 'string', format: 'uuid' },
                vendorName: { type: 'string', maxLength: 120 },
                invoiceNumber: { type: 'string', maxLength: 80 },
                amount: { type: 'string', description: 'Positive decimal string (<= 7 decimals)' },
                currency: { type: 'string', default: 'USD' },
                assetCode: { type: 'string', default: 'USDC' },
                destinationWallet: { type: 'string' },
                invoiceDate: { type: 'string', description: 'YYYY-MM-DD or ISO-8601' },
                dueDate: { type: 'string', description: 'YYYY-MM-DD or ISO-8601' },
                description: { type: 'string', maxLength: 1000 },
              },
            },
          },
        },
      },
      responses: {
        '201': jsonResponse(
          'Invoice created',
          successEnvelope({ $ref: '#/components/schemas/Invoice' }),
        ),
        '400': stdErrors['400'],
        '409': jsonResponse('Duplicate invoice fingerprint', errorRef),
      },
    },
  },
  '/api/invoices/{id}': {
    get: {
      tags: ['Invoices'],
      summary: 'Get invoice detail',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': jsonResponse('Invoice', successEnvelope({ $ref: '#/components/schemas/Invoice' })),
        '404': stdErrors['404'],
      },
    },
    patch: {
      tags: ['Invoices'],
      summary: 'Update editable invoice fields (never mutates APPROVED/SUBMITTED/CONFIRMED)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      requestBody: {
        required: true,
        content: { 'application/json': { schema: { type: 'object' } } },
      },
      responses: {
        '200': jsonResponse(
          'Updated invoice',
          successEnvelope({ $ref: '#/components/schemas/Invoice' }),
        ),
        '403': stdErrors['403'],
        '409': jsonResponse('Invoice status not editable or duplicate', errorRef),
      },
    },
    delete: {
      tags: ['Invoices'],
      summary: 'Delete DRAFT, NEEDS_CORRECTION, or REJECTED invoice (ADMIN or creator)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': jsonResponse('Deleted', successEnvelope({ type: 'object' })),
        '403': stdErrors['403'],
        '409': jsonResponse('Status not deletable', errorRef),
      },
    },
  },
  '/api/invoices/{id}/upload': {
    post: {
      tags: ['Invoices'],
      summary:
        'Upload private PDF/PNG/JPEG/WEBP document (validated by extension, MIME & magic bytes)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              required: ['file'],
              properties: { file: { type: 'string', format: 'binary' } },
            },
          },
        },
      },
      responses: {
        '200': jsonResponse(
          'Document stored privately',
          successEnvelope({ $ref: '#/components/schemas/Invoice' }),
        ),
        '400': stdErrors['400'],
        '403': stdErrors['403'],
      },
    },
  },
  '/api/invoices/{id}/document': {
    get: {
      tags: ['Invoices'],
      summary: 'Download private invoice document (attachment + nosniff)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': {
          description: 'Binary document stream',
          content: {
            'application/pdf': { schema: { type: 'string', format: 'binary' } },
            'image/png': { schema: { type: 'string', format: 'binary' } },
            'image/jpeg': { schema: { type: 'string', format: 'binary' } },
            'image/webp': { schema: { type: 'string', format: 'binary' } },
          },
        },
        '404': stdErrors['404'],
      },
    },
  },
  '/api/invoices/{id}/extract': {
    post: {
      tags: ['AI Extraction'],
      summary: 'Run untrusted AI/OCR extraction on uploaded document (ADMIN, REQUESTER)',
      description:
        'Treats document contents as untrusted input. Never approves vendors, overrides policies, or authorizes payments.',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { $ref: '#/components/parameters/IdempotencyKeyHeader' },
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      requestBody: {
        required: false,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              additionalProperties: false,
              properties: {
                idempotencyKey: { type: 'string', maxLength: 128 },
                force: { type: 'boolean', default: false },
              },
            },
          },
        },
      },
      responses: {
        '200': jsonResponse('Extraction result', successEnvelope({ type: 'object' })),
        '502': jsonResponse('Upstream AI failure (traceable FAILED record created)', errorRef),
        '504': jsonResponse('Upstream AI timeout (traceable FAILED record created)', errorRef),
      },
    },
  },
  '/api/invoices/{id}/extractions': {
    get: {
      tags: ['AI Extraction'],
      summary: 'List extraction attempts (SUCCEEDED, NEEDS_CORRECTION, FAILED)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': jsonResponse(
          'Extraction history',
          successEnvelope({ type: 'array', items: { type: 'object' } }),
        ),
        '404': stdErrors['404'],
      },
    },
  },
  '/api/invoices/{id}/evaluate': {
    post: {
      tags: ['Policies'],
      summary: 'Run deterministic policy check (ADMIN, REQUESTER, APPROVER)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': jsonResponse('PolicyEvaluation result', successEnvelope({ type: 'object' })),
        '403': stdErrors['403'],
        '404': stdErrors['404'],
      },
    },
  },
  '/api/invoices/{id}/evaluation': {
    get: {
      tags: ['Policies'],
      summary: 'Get latest persisted PolicyEvaluation and policy staleness status',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': jsonResponse(
          'Latest evaluation (or null when invoice has not been evaluated yet)',
          successEnvelope({ type: 'object', nullable: true }),
        ),
        '404': stdErrors['404'],
      },
    },
  },
  '/api/invoices/{id}/submit': {
    post: {
      tags: ['Approvals'],
      summary: 'Submit policy-eligible invoice for human approval (ADMIN, REQUESTER)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '201': jsonResponse('ApprovalRequest created', successEnvelope({ type: 'object' })),
        '409': jsonResponse('Invalid invoice state or active approval exists', errorRef),
        '422': jsonResponse('Policy blocked', errorRef),
      },
    },
  },
  '/api/invoices/{id}/history': {
    get: {
      tags: ['Invoices', 'Audit'],
      summary:
        'Retrieve full Invoice -> Policy -> Approval -> Payment -> Receipt -> Audit traceability',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': jsonResponse('Full traceability chain', successEnvelope({ type: 'object' })),
        '404': stdErrors['404'],
      },
    },
  },
  '/api/approvals/pending': {
    get: {
      tags: ['Approvals'],
      summary: 'List pending approval requests in workspace (capped at 200)',
      security: bearerAuth,
      parameters: [wsHeader],
      responses: {
        '200': jsonResponse(
          'Pending queue',
          successEnvelope({ type: 'array', items: { type: 'object' } }),
        ),
      },
    },
  },
  '/api/approvals/history': {
    get: {
      tags: ['Approvals'],
      summary: 'List approval requests with filters (capped at 200)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'invoiceId', in: 'query', schema: { type: 'string', format: 'uuid' } },
        { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/ApprovalStatus' } },
      ],
      responses: {
        '200': jsonResponse(
          'Approval history',
          successEnvelope({ type: 'array', items: { type: 'object' } }),
        ),
      },
    },
  },
  '/api/approvals/{id}': {
    get: {
      tags: ['Approvals'],
      summary: 'Get single approval request and recorded human decisions',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': jsonResponse('Approval request detail', successEnvelope({ type: 'object' })),
        '404': stdErrors['404'],
      },
    },
  },
  '/api/approvals/{id}/approve': {
    post: {
      tags: ['Approvals'],
      summary: 'Approve invoice (ADMIN, APPROVER; prevents self-approval & stale-policy bypass)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      requestBody: {
        required: false,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              additionalProperties: false,
              properties: { reason: { type: 'string', maxLength: 500 } },
            },
          },
        },
      },
      responses: {
        '200': jsonResponse('Approval vote/grant recorded', successEnvelope({ type: 'object' })),
        '403': stdErrors['403'],
        '409': jsonResponse('Concurrent conflict, stale policy, or already decided', errorRef),
      },
    },
  },
  '/api/approvals/{id}/reject': {
    post: {
      tags: ['Approvals'],
      summary: 'Reject approval request with mandatory reason (ADMIN, APPROVER)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['reason'],
              additionalProperties: false,
              properties: { reason: { type: 'string', minLength: 3, maxLength: 500 } },
            },
          },
        },
      },
      responses: {
        '200': jsonResponse('Approval rejected', successEnvelope({ type: 'object' })),
        '403': stdErrors['403'],
        '409': jsonResponse('Already decided or concurrent modification', errorRef),
      },
    },
  },
  '/api/stellar/config': {
    get: {
      tags: ['Stellar (Testnet Only)'],
      summary: 'Get validated Stellar Testnet configuration and USDC asset/issuer metadata',
      security: bearerAuth,
      responses: {
        '200': jsonResponse('Testnet Stellar configuration', successEnvelope({ type: 'object' })),
        '401': stdErrors['401'],
      },
    },
  },
  '/api/stellar/accounts/check': {
    post: {
      tags: ['Stellar (Testnet Only)'],
      summary: 'Verify Testnet account existence, XLM reserves/fees, and USDC trustline readiness',
      security: bearerAuth,
      parameters: [wsHeader],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['sourceWallet'],
              additionalProperties: false,
              properties: {
                sourceWallet: { type: 'string' },
                destinationWallet: { type: 'string' },
                amount: {
                  type: 'string',
                  description: 'Optional positive decimal (<= 7 decimals)',
                },
              },
            },
          },
        },
      },
      responses: {
        '200': jsonResponse('Live Testnet readiness report', successEnvelope({ type: 'object' })),
        '400': stdErrors['400'],
      },
    },
  },
  '/api/payments': {
    get: {
      tags: ['Payments'],
      summary: 'List workspace payments (capped at 200)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'invoiceId', in: 'query', schema: { type: 'string', format: 'uuid' } },
        { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/PaymentStatus' } },
      ],
      responses: {
        '200': jsonResponse(
          'Payments list',
          successEnvelope({ type: 'array', items: { $ref: '#/components/schemas/Payment' } }),
        ),
      },
    },
  },
  '/api/payments/{id}': {
    get: {
      tags: ['Payments'],
      summary: 'Get payment details by ID',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': jsonResponse(
          'Payment detail',
          successEnvelope({ $ref: '#/components/schemas/Payment' }),
        ),
        '404': stdErrors['404'],
      },
    },
  },
  '/api/payments/{invoiceId}/prepare': {
    post: {
      tags: ['Payments'],
      summary:
        'Prepare unsigned Stellar Testnet USDC transaction XDR (ADMIN, APPROVER; non-custodial)',
      description:
        'Validates APPROVED invoice, approved vendor, unchanged destination wallet, fresh policy, live Testnet trustlines/balances, and returns unsigned XDR for client wallet signing.',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { $ref: '#/components/parameters/IdempotencyKeyHeader' },
        {
          name: 'invoiceId',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['sourceWallet'],
              additionalProperties: false,
              properties: {
                sourceWallet: {
                  type: 'string',
                  description: 'Connected Freighter G... public key',
                },
                idempotencyKey: { type: 'string', minLength: 1, maxLength: 128 },
              },
            },
          },
        },
      },
      responses: {
        '200': jsonResponse(
          'Idempotent replay of existing prepared payment',
          successEnvelope({ type: 'object' }),
        ),
        '201': jsonResponse('Unsigned payment prepared', successEnvelope({ type: 'object' })),
        '403': stdErrors['403'],
        '409': jsonResponse('Invoice not approved or concurrent preparation', errorRef),
        '422': jsonResponse('Trustline, balance, or policy failure', errorRef),
      },
    },
  },
  '/api/payments/{paymentId}/submit': {
    post: {
      tags: ['Payments'],
      summary:
        'Validate wallet-signed XDR against intent and submit to Stellar Testnet (ADMIN, APPROVER)',
      description:
        'Rejects tampered destination/amount/asset/issuer/sequence/ops/fee/timebounds or missing Ed25519 signatures. Transitions to SUBMITTED, never CONFIRMED directly.',
      security: bearerAuth,
      parameters: [
        wsHeader,
        {
          name: 'paymentId',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              required: ['signedXdr'],
              additionalProperties: false,
              properties: {
                signedXdr: { type: 'string', minLength: 10, maxLength: 20000 },
              },
            },
          },
        },
      },
      responses: {
        '200': jsonResponse(
          'Submitted to Stellar Testnet',
          successEnvelope({ $ref: '#/components/schemas/Payment' }),
        ),
        '202': jsonResponse(
          'Ambiguous network timeout; flagged RECONCILIATION_REQUIRED',
          successEnvelope({ $ref: '#/components/schemas/Payment' }),
        ),
        '409': jsonResponse('Duplicate submission or invalid state', errorRef),
        '422': jsonResponse(
          'Anti-tamper, signature, expiry, or Stellar ledger rejection',
          errorRef,
        ),
      },
    },
  },
  '/api/payments/{id}/verify': {
    get: {
      tags: ['Payments'],
      summary: 'Verify payment settlement directly against Stellar Testnet Horizon',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': jsonResponse('Verification outcome', successEnvelope({ type: 'object' })),
        '404': stdErrors['404'],
      },
    },
  },
  '/api/payments/{paymentId}/receipt': {
    get: {
      tags: ['Receipts'],
      summary:
        'Retrieve or idempotently persist payment receipt backed by verified DB & Stellar data',
      security: bearerAuth,
      parameters: [
        wsHeader,
        {
          name: 'paymentId',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      responses: {
        '200': jsonResponse(
          'Payment receipt',
          successEnvelope({ $ref: '#/components/schemas/PaymentReceipt' }),
        ),
        '404': stdErrors['404'],
      },
    },
  },
  '/api/payments/{paymentId}/receipt/download': {
    get: {
      tags: ['Receipts'],
      summary:
        'Download binary PDF payment receipt (honestly marks unconfirmed/failed/confirmed state)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        {
          name: 'paymentId',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      responses: {
        '200': {
          description: 'PDF receipt stream',
          content: {
            'application/pdf': { schema: { type: 'string', format: 'binary' } },
          },
        },
        '404': stdErrors['404'],
      },
    },
  },
  '/api/audit': {
    get: {
      tags: ['Audit'],
      summary: 'Query workspace-scoped append-only audit log (ADMIN, APPROVER only)',
      security: bearerAuth,
      parameters: [
        wsHeader,
        { name: 'action', in: 'query', schema: { type: 'string', maxLength: 100 } },
        { name: 'entityType', in: 'query', schema: { type: 'string', maxLength: 64 } },
        { name: 'entityId', in: 'query', schema: { type: 'string', maxLength: 128 } },
        { name: 'actorId', in: 'query', schema: { type: 'string', format: 'uuid' } },
        {
          name: 'from',
          in: 'query',
          schema: { type: 'string', description: 'YYYY-MM-DD or ISO-8601' },
        },
        {
          name: 'to',
          in: 'query',
          schema: { type: 'string', description: 'YYYY-MM-DD or ISO-8601' },
        },
        {
          name: 'page',
          in: 'query',
          schema: { type: 'integer', minimum: 1, maximum: 10000, default: 1 },
        },
        {
          name: 'limit',
          in: 'query',
          schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
        },
        {
          name: 'order',
          in: 'query',
          schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' },
        },
      ],
      responses: {
        '200': jsonResponse('Paginated audit events', successEnvelope({ type: 'object' })),
        '400': stdErrors['400'],
        '403': stdErrors['403'],
      },
    },
  },
};
