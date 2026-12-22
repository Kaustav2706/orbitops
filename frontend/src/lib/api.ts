import type {
  ApiErrorEnvelope,
  ApiSuccessEnvelope,
  ApprovalRequest,
  AuditListResponse,
  AuthMeResponse,
  AuthSessionResponse,
  CreateInvoicePayload,
  CreateVendorPayload,
  ExtractInvoiceResult,
  HealthResponse,
  Invoice,
  InvoiceExtraction,
  InvoiceStatus,
  InvoiceTraceabilityHistory,
  Payment,
  PaymentReceipt,
  PaymentStatus,
  PolicyEvaluation,
  PreparePaymentResult,
  StellarAccountCheckResponse,
  StellarConfig,
  UpdateInvoicePayload,
  UpdateVendorPayload,
  UpdateWorkspacePolicyPayload,
  Vendor,
  VerifyPaymentResult,
  WorkspaceDetail,
  WorkspaceListItem,
  WorkspaceMember,
  WorkspacePolicy,
  WorkspaceRole,
} from '../types/api';
import { demoApi } from './demoData';
import { getStoredToken, getStoredWorkspaceId } from './session';

export const IS_DEMO_MODE =
  String(import.meta.env.VITE_DEMO_MODE ?? '').trim().toLowerCase() === 'true';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:4000'
).replace(/\/+$/, '');

export const API_DOCS_URL = `${API_BASE_URL}/api/docs`;

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;
  readonly details: unknown;

  constructor(params: {
    message: string;
    status: number;
    code: string;
    requestId?: string | null;
    details?: unknown;
  }) {
    super(params.message);
    this.name = 'ApiError';
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId ?? null;
    this.details = params.details;
  }
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(16).slice(2, 12)}`;
}

export function createIdempotencyKey(prefix: string): string {
  return `${prefix}-${generateUuid()}`;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  formData?: FormData;
  workspaceScoped?: boolean;
  workspaceIdOverride?: string;
  idempotencyKey?: string;
  query?: Record<string, string | number | boolean | undefined | null>;
  skipAuth?: boolean;
}

function buildUrl(
  path: string,
  query?: Record<string, string | number | boolean | undefined | null>,
): string {
  const url = new URL(`${API_BASE_URL}${path}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && String(v).length > 0) {
        url.searchParams.set(k, String(v));
      }
    }
  }
  return url.toString();
}

function buildHeaders(options: RequestOptions): { headers: Headers; requestId: string } {
  const headers = new Headers();
  const requestId = generateUuid();
  headers.set('X-Request-Id', requestId);

  if (!options.skipAuth) {
    const token = getStoredToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  if (options.workspaceScoped !== false) {
    const wsId = options.workspaceIdOverride ?? getStoredWorkspaceId();
    if (wsId) {
      headers.set('x-workspace-id', wsId);
    }
  }

  if (options.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey);
  }

  if (options.body !== undefined && !options.formData) {
    headers.set('Content-Type', 'application/json');
  }

  return { headers, requestId };
}

async function parseErrorResponse(res: Response, fallbackRequestId: string): Promise<ApiError> {
  const headerReqId = res.headers.get('x-request-id') || fallbackRequestId;
  let parsed: Partial<ApiErrorEnvelope> | null = null;
  try {
    parsed = (await res.json()) as Partial<ApiErrorEnvelope>;
  } catch {
    parsed = null;
  }

  if (parsed && parsed.error) {
    return new ApiError({
      message: parsed.error.message || `Request failed with HTTP ${res.status}`,
      status: res.status,
      code: parsed.error.code || `HTTP_${res.status}`,
      requestId: parsed.requestId || headerReqId,
      details: parsed.error.details,
    });
  }

  return new ApiError({
    message: res.statusText || `Request failed with HTTP ${res.status}`,
    status: res.status,
    code: `HTTP_${res.status}`,
    requestId: headerReqId,
  });
}

async function requestJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const url = buildUrl(path, options.query);
  const { headers, requestId } = buildHeaders(options);

  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.formData
        ? options.formData
        : options.body !== undefined
          ? JSON.stringify(options.body)
          : undefined,
    });
  } catch (err) {
    throw new ApiError({
      message:
        err instanceof Error
          ? `Cannot reach OrbitOps API (${API_BASE_URL}): ${err.message}`
          : `Cannot reach OrbitOps API (${API_BASE_URL}).`,
      status: 0,
      code: 'NETWORK_ERROR',
      requestId,
    });
  }

  if (!res.ok) {
    const err = await parseErrorResponse(res, requestId);
    if (err.status === 401 && !options.skipAuth && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw err;
  }

  const envelope = (await res.json()) as ApiSuccessEnvelope<T>;
  return envelope.data;
}

async function requestBlob(path: string, options: RequestOptions = {}): Promise<{
  blob: Blob;
  contentType: string;
  filename: string | null;
}> {
  const url = buildUrl(path, options.query);
  const { headers, requestId } = buildHeaders(options);

  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
    });
  } catch (err) {
    throw new ApiError({
      message:
        err instanceof Error
          ? `Cannot reach OrbitOps API (${API_BASE_URL}): ${err.message}`
          : `Cannot reach OrbitOps API (${API_BASE_URL}).`,
      status: 0,
      code: 'NETWORK_ERROR',
      requestId,
    });
  }

  if (!res.ok) {
    const err = await parseErrorResponse(res, requestId);
    if (err.status === 401 && !options.skipAuth && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw err;
  }

  const contentType = res.headers.get('content-type') || 'application/octet-stream';
  const disposition = res.headers.get('content-disposition') || '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const blob = await res.blob();
  return { blob, contentType, filename: match && match[1] ? match[1] : null };
}

const realApi = {
  health: {
    check: () => requestJson<HealthResponse>('/api/health', { skipAuth: true, workspaceScoped: false }),
  },

  auth: {
    login: (payload: { email: string; password: string }) =>
      requestJson<AuthSessionResponse>('/api/auth/login', {
        method: 'POST',
        body: payload,
        skipAuth: true,
        workspaceScoped: false,
      }),
    register: (payload: { name: string; email: string; password: string; workspaceName?: string }) =>
      requestJson<AuthSessionResponse>('/api/auth/register', {
        method: 'POST',
        body: payload,
        skipAuth: true,
        workspaceScoped: false,
      }),
    me: () => requestJson<AuthMeResponse>('/api/auth/me', { workspaceScoped: false }),
  },

  workspaces: {
    list: () => requestJson<WorkspaceListItem[]>('/api/workspaces', { workspaceScoped: false }),
    create: (payload: { name: string }) =>
      requestJson<WorkspaceListItem>('/api/workspaces', {
        method: 'POST',
        body: payload,
        workspaceScoped: false,
      }),
    detail: (workspaceId: string) =>
      requestJson<WorkspaceDetail>(`/api/workspaces/${workspaceId}`, { workspaceScoped: false }),
    members: (workspaceId: string) =>
      requestJson<WorkspaceMember[]>(`/api/workspaces/${workspaceId}/members`, {
        workspaceScoped: false,
      }),
    addMember: (workspaceId: string, payload: { email: string; role: WorkspaceRole }) =>
      requestJson<WorkspaceMember>(`/api/workspaces/${workspaceId}/members`, {
        method: 'POST',
        body: payload,
        workspaceScoped: false,
      }),
    updateMemberRole: (workspaceId: string, memberId: string, role: WorkspaceRole) =>
      requestJson<WorkspaceMember>(`/api/workspaces/${workspaceId}/members/${memberId}`, {
        method: 'PATCH',
        body: { role },
        workspaceScoped: false,
      }),
    removeMember: (workspaceId: string, memberId: string) =>
      requestJson<{ removed?: boolean }>(`/api/workspaces/${workspaceId}/members/${memberId}`, {
        method: 'DELETE',
        workspaceScoped: false,
      }),
  },

  policies: {
    get: () => requestJson<WorkspacePolicy>('/api/policies'),
    update: (payload: UpdateWorkspacePolicyPayload) =>
      requestJson<WorkspacePolicy>('/api/policies', {
        method: 'PUT',
        body: payload,
      }),
  },

  vendors: {
    list: (params?: { isApproved?: boolean; search?: string }) =>
      requestJson<Vendor[]>('/api/vendors', {
        query: {
          isApproved: params?.isApproved === undefined ? undefined : String(params.isApproved),
          search: params?.search,
        },
      }),
    get: (id: string) => requestJson<Vendor>(`/api/vendors/${id}`),
    create: (payload: CreateVendorPayload) =>
      requestJson<Vendor>('/api/vendors', {
        method: 'POST',
        body: payload,
      }),
    update: (id: string, payload: UpdateVendorPayload) =>
      requestJson<Vendor>(`/api/vendors/${id}`, {
        method: 'PATCH',
        body: payload,
      }),
    delete: (id: string) =>
      requestJson<{ deleted?: boolean }>(`/api/vendors/${id}`, {
        method: 'DELETE',
      }),
  },

  invoices: {
    list: (params?: { status?: InvoiceStatus; vendorId?: string }) =>
      requestJson<Invoice[]>('/api/invoices', {
        query: {
          status: params?.status,
          vendorId: params?.vendorId,
        },
      }),
    get: (id: string) => requestJson<Invoice>(`/api/invoices/${id}`),
    create: (payload: CreateInvoicePayload) =>
      requestJson<Invoice>('/api/invoices', {
        method: 'POST',
        body: payload,
      }),
    update: (id: string, payload: UpdateInvoicePayload) =>
      requestJson<Invoice>(`/api/invoices/${id}`, {
        method: 'PATCH',
        body: payload,
      }),
    delete: (id: string) =>
      requestJson<{ deleted: boolean }>(`/api/invoices/${id}`, {
        method: 'DELETE',
      }),
    uploadDocument: (id: string, file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      return requestJson<Invoice>(`/api/invoices/${id}/upload`, {
        method: 'POST',
        formData,
      });
    },
    fetchDocument: (id: string) => requestBlob(`/api/invoices/${id}/document`),
    extract: (id: string, opts?: { idempotencyKey?: string; force?: boolean }) => {
      const key = opts?.idempotencyKey ?? createIdempotencyKey('extract');
      return requestJson<ExtractInvoiceResult>(`/api/invoices/${id}/extract`, {
        method: 'POST',
        idempotencyKey: key,
        body: { idempotencyKey: key, force: opts?.force ?? false },
      });
    },
    extractions: (id: string) => requestJson<InvoiceExtraction[]>(`/api/invoices/${id}/extractions`),
    evaluate: (id: string) =>
      requestJson<PolicyEvaluation>(`/api/invoices/${id}/evaluate`, {
        method: 'POST',
      }),
    evaluation: (id: string) =>
      requestJson<PolicyEvaluation | null>(`/api/invoices/${id}/evaluation`),
    submitForApproval: (id: string) =>
      requestJson<ApprovalRequest>(`/api/invoices/${id}/submit`, {
        method: 'POST',
        idempotencyKey: createIdempotencyKey('submit-approval'),
      }),
    history: (id: string) => requestJson<InvoiceTraceabilityHistory>(`/api/invoices/${id}/history`),
  },

  approvals: {
    pending: () => requestJson<ApprovalRequest[]>('/api/approvals/pending'),
    history: (params?: { invoiceId?: string; status?: string }) =>
      requestJson<ApprovalRequest[]>('/api/approvals/history', {
        query: {
          invoiceId: params?.invoiceId,
          status: params?.status,
        },
      }),
    get: (id: string) => requestJson<ApprovalRequest>(`/api/approvals/${id}`),
    approve: (id: string, reason?: string) =>
      requestJson<ApprovalRequest>(`/api/approvals/${id}/approve`, {
        method: 'POST',
        idempotencyKey: createIdempotencyKey('approve'),
        body: reason && reason.trim().length > 0 ? { reason: reason.trim() } : {},
      }),
    reject: (id: string, reason: string) =>
      requestJson<ApprovalRequest>(`/api/approvals/${id}/reject`, {
        method: 'POST',
        idempotencyKey: createIdempotencyKey('reject'),
        body: { reason: reason.trim() },
      }),
  },

  stellar: {
    config: () => requestJson<StellarConfig>('/api/stellar/config', { workspaceScoped: false }),
    checkAccounts: (payload: {
      sourceWallet: string;
      destinationWallet?: string;
      amount?: string;
    }) =>
      requestJson<StellarAccountCheckResponse>('/api/stellar/accounts/check', {
        method: 'POST',
        body: payload,
      }),
  },

  payments: {
    list: (params?: { invoiceId?: string; status?: PaymentStatus }) =>
      requestJson<Payment[]>('/api/payments', {
        query: {
          invoiceId: params?.invoiceId,
          status: params?.status,
        },
      }),
    get: (id: string) => requestJson<Payment>(`/api/payments/${id}`),
    prepare: (invoiceId: string, sourceWallet: string, idempotencyKey?: string) => {
      const key = idempotencyKey ?? createIdempotencyKey('pay-prepare');
      return requestJson<PreparePaymentResult>(`/api/payments/${invoiceId}/prepare`, {
        method: 'POST',
        idempotencyKey: key,
        body: { sourceWallet, idempotencyKey: key },
      });
    },
    submit: (paymentId: string, signedXdr: string) =>
      requestJson<Payment>(`/api/payments/${paymentId}/submit`, {
        method: 'POST',
        idempotencyKey: createIdempotencyKey('pay-submit'),
        body: { signedXdr },
      }),
    verify: (paymentId: string) => requestJson<VerifyPaymentResult>(`/api/payments/${paymentId}/verify`),
    receipt: (paymentId: string) =>
      requestJson<PaymentReceipt>(`/api/payments/${paymentId}/receipt`),
    downloadReceiptPdf: (paymentId: string) =>
      requestBlob(`/api/payments/${paymentId}/receipt/download`),
  },

  audit: {
    list: (params?: {
      action?: string;
      entityType?: string;
      entityId?: string;
      actorId?: string;
      from?: string;
      to?: string;
      page?: number;
      limit?: number;
      order?: 'asc' | 'desc';
    }) =>
      requestJson<AuditListResponse>('/api/audit', {
        query: {
          action: params?.action,
          entityType: params?.entityType,
          entityId: params?.entityId,
          actorId: params?.actorId,
          from: params?.from,
          to: params?.to,
          page: params?.page,
          limit: params?.limit,
          order: params?.order,
        },
      }),
  },
};

export const api: typeof realApi = IS_DEMO_MODE ? demoApi : realApi;
