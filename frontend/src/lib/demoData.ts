/**
 * Temporary in-memory demo dataset & stateful handler engine
 * activated ONLY when VITE_DEMO_MODE=true.
 *
 * When VITE_DEMO_MODE=false (default), src/lib/api.ts calls the real
 * Node.js backend exclusively and this module is never invoked.
 */

import type {
  ActorSummary,
  ApprovalRequest,
  AuditEvent,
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
  PublicUser,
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
import { formatBaseUnitsDisplay, parseDecimalToBaseUnits } from './money';
import { getStoredWorkspaceId } from './session';

const DEMO_WS_1 = '11111111-1111-4111-8111-111111111101';
const DEMO_WS_2 = '11111111-1111-4111-8111-111111111102';
const DEMO_USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';
const DEMO_TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015';
const DEMO_SOURCE_WALLET = 'GB7AT3YQ7N4P5W2K8X9V6M3R4S5T6U7V8W9X2Y3Z4A5B6C7D8E9FK2PR';

const USERS: Record<string, PublicUser> = {
  khushi: {
    id: 'u-khushi-0001-4000-8000-000000000001',
    name: 'Khushi Rathore',
    email: 'khushi@company.in',
    createdAt: '2026-10-12T06:30:00.000Z',
  },
  durgesh: {
    id: 'u-durgesh-0002-4000-8000-000000000002',
    name: 'Durgesh Sharma',
    email: 'durgesh@company.in',
    createdAt: '2026-10-12T06:35:00.000Z',
  },
  arjun: {
    id: 'u-arjun-0003-4000-8000-000000000003',
    name: 'Arjun Mehta',
    email: 'arjun.mehta@company.in',
    createdAt: '2026-10-18T09:15:00.000Z',
  },
  priya: {
    id: 'u-priya-0004-4000-8000-000000000004',
    name: 'Priya Nair',
    email: 'priya.nair@company.in',
    createdAt: '2026-11-02T11:20:00.000Z',
  },
};

function toActor(u: PublicUser): ActorSummary {
  return { id: u.id, name: u.name, email: u.email };
}

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(16).slice(2, 10);
  const ts = Date.now().toString(16).slice(-6);
  return `${prefix}-${ts}-${rand}`;
}

function delay(ms = 140): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function currentWorkspaceId(): string {
  return getStoredWorkspaceId() || DEMO_WS_1;
}

interface DemoState {
  currentUser: PublicUser;
  workspaces: WorkspaceListItem[];
  membersByWs: Record<string, WorkspaceMember[]>;
  policyByWs: Record<string, WorkspacePolicy>;
  vendors: Vendor[];
  invoices: Invoice[];
  extractions: InvoiceExtraction[];
  evaluations: PolicyEvaluation[];
  approvals: ApprovalRequest[];
  payments: Payment[];
  receipts: PaymentReceipt[];
  auditEvents: AuditEvent[];
}

function createInitialState(): DemoState {
  const kaveriWallet = 'GAB47S6D4S6R6H2XW7W3X9N2M4K5P6Q7R8S9T2U3V4W5X6Y7Z8A2X9N2';
  const bharatWallet = 'GCB25K7D4S6R6H2XW7W3X9N2M4K5P6Q7R8S9T2U3V4W5X6Y7Z8A2M7Q4';
  const deccanWallet = 'GDD82N3D4S6R6H2XW7W3X9N2M4K5P6Q7R8S9T2U3V4W5X6Y7Z8A2J5R8';
  const shaktiWallet = 'GEF94P8D4S6R6H2XW7W3X9N2M4K5P6Q7R8S9T2U3V4W5X6Y7Z8A2T3W1';
  const mumbaiWallet = 'GGH61V2D4S6R6H2XW7W3X9N2M4K5P6Q7R8S9T2U3V4W5X6Y7Z8A2L6Y9';
  const karnatakaWallet = 'GJK39C5D4S6R6H2XW7W3X9N2M4K5P6Q7R8S9T2U3V4W5X6Y7Z8A2H4B3';

  const vendors: Vendor[] = [
    {
      id: 'v-kaveri-01',
      workspaceId: DEMO_WS_1,
      name: 'Kaveri Cloud Systems Pvt Ltd',
      email: 'billing@kaveri.in',
      contactDetails: 'GSTIN: 29AAFCS8291M1Z5 · Marathahalli, Bengaluru',
      walletAddress: kaveriWallet,
      isApproved: true,
      approvedBy: USERS.khushi!.id,
      approvedAt: '2026-10-20T08:00:00.000Z',
      createdAt: '2026-10-15T10:00:00.000Z',
      updatedAt: '2026-10-20T08:00:00.000Z',
    },
    {
      id: 'v-bharat-02',
      workspaceId: DEMO_WS_1,
      name: 'Bharat Compute LLP',
      email: 'accounts@bharatcompute.in',
      contactDetails: 'GSTIN: 27AABFB1244K1Z2 · Hinjewadi Phase 2, Pune',
      walletAddress: bharatWallet,
      isApproved: true,
      approvedBy: USERS.khushi!.id,
      approvedAt: '2026-10-22T09:30:00.000Z',
      createdAt: '2026-10-18T07:45:00.000Z',
      updatedAt: '2026-10-22T09:30:00.000Z',
    },
    {
      id: 'v-deccan-03',
      workspaceId: DEMO_WS_1,
      name: 'Deccan Logistics & Freight',
      email: 'finance@deccanlogistics.in',
      contactDetails: 'GSTIN: 36AAACD9921H1Z8 · HITEC City, Hyderabad',
      walletAddress: deccanWallet,
      isApproved: false,
      approvedBy: null,
      approvedAt: null,
      createdAt: '2026-12-08T11:00:00.000Z',
      updatedAt: '2026-12-08T11:00:00.000Z',
    },
    {
      id: 'v-shakti-04',
      workspaceId: DEMO_WS_1,
      name: 'Shakti Fiber Tech Pvt Ltd',
      email: 'treasury@shaktifiber.in',
      contactDetails: 'GSTIN: 24AAECS4412P1Z4 · GIFT City, Gandhinagar',
      walletAddress: shaktiWallet,
      isApproved: true,
      approvedBy: USERS.khushi!.id,
      approvedAt: '2026-11-01T12:15:00.000Z',
      createdAt: '2026-10-25T14:20:00.000Z',
      updatedAt: '2026-11-01T12:15:00.000Z',
    },
    {
      id: 'v-mumbai-05',
      workspaceId: DEMO_WS_1,
      name: 'Mumbai Edge Transit',
      email: 'ar@mumbaiedge.in',
      contactDetails: 'GSTIN: 27AADCM7730Q1Z9 · BKC, Mumbai',
      walletAddress: mumbaiWallet,
      isApproved: true,
      approvedBy: USERS.durgesh!.id,
      approvedAt: '2026-11-10T10:00:00.000Z',
      createdAt: '2026-11-05T08:10:00.000Z',
      updatedAt: '2026-11-10T10:00:00.000Z',
    },
    {
      id: 'v-karnataka-06',
      workspaceId: DEMO_WS_1,
      name: 'Karnataka Power Data Infra',
      email: 'settlements@kpdi.in',
      contactDetails: 'GSTIN: 29AACCK6109E1Z1 · Electronic City, Bengaluru',
      walletAddress: karnatakaWallet,
      isApproved: true,
      approvedBy: USERS.khushi!.id,
      approvedAt: '2026-10-29T15:00:00.000Z',
      createdAt: '2026-10-21T09:00:00.000Z',
      updatedAt: '2026-10-29T15:00:00.000Z',
    },
  ];

  const invoices: Invoice[] = [
    {
      id: 'inv-2026-0842',
      workspaceId: DEMO_WS_1,
      vendorId: 'v-kaveri-01',
      createdBy: USERS.durgesh!.id,
      invoiceNumber: 'INV-2026-0842',
      vendorName: 'Kaveri Cloud Systems Pvt Ltd',
      invoiceDate: '2026-12-18T00:00:00.000Z',
      dueDate: '2027-01-17T00:00:00.000Z',
      description: 'Cloud Infrastructure Support & Node Operations (Nov 2026) | GSTIN: 29AAFCS8291M1Z5',
      amount: '42850.00',
      currency: 'USD',
      assetCode: 'USDC',
      destinationWallet: kaveriWallet,
      invoiceFingerprint: 'fp-kaveri-0842',
      hasDocument: false,
      fileMimeType: null,
      fileOriginalName: 'INV-2026-0842_kaveri_cloud.pdf',
      fileSizeBytes: 248320,
      lineItems: [
        { description: 'Cloud Infrastructure Support & Node Operations (Nov 2026)', quantity: '1', unit_price: '24500.00', line_total: '24500.00' },
        { description: 'Cross-Chain Relayer & Settlement API Maintenance', quantity: '1', unit_price: '18350.00', line_total: '18350.00' },
      ],
      status: 'PENDING_APPROVAL',
      createdAt: '2026-12-18T10:15:00.000Z',
      updatedAt: '2026-12-18T11:02:00.000Z',
      vendor: { id: 'v-kaveri-01', name: 'Kaveri Cloud Systems Pvt Ltd', walletAddress: kaveriWallet, isApproved: true },
    },
    {
      id: 'inv-2026-1047',
      workspaceId: DEMO_WS_1,
      vendorId: 'v-bharat-02',
      createdBy: USERS.arjun!.id,
      invoiceNumber: 'INV-2026-1047',
      vendorName: 'Bharat Compute LLP',
      invoiceDate: '2026-12-14T00:00:00.000Z',
      dueDate: '2026-12-28T00:00:00.000Z',
      description: 'GPU Batch Processing & OCR Cluster Reserve | GSTIN: 27AABFB1244K1Z2',
      amount: '12850.00',
      currency: 'USD',
      assetCode: 'USDC',
      destinationWallet: bharatWallet,
      invoiceFingerprint: 'fp-bharat-1047',
      hasDocument: false,
      fileMimeType: null,
      fileOriginalName: null,
      fileSizeBytes: null,
      lineItems: [
        { description: 'OCR Cluster Compute Hours (Dec 2026)', quantity: '1', unit_price: '12850.00', line_total: '12850.00' },
      ],
      status: 'EXTRACTED',
      createdAt: '2026-12-15T08:10:00.000Z',
      updatedAt: '2026-12-15T08:22:00.000Z',
      vendor: { id: 'v-bharat-02', name: 'Bharat Compute LLP', walletAddress: bharatWallet, isApproved: true },
    },
    {
      id: 'inv-2026-1046',
      workspaceId: DEMO_WS_1,
      vendorId: 'v-deccan-03',
      createdBy: USERS.arjun!.id,
      invoiceNumber: 'INV-2026-1046',
      vendorName: 'Deccan Logistics & Freight',
      invoiceDate: '2026-12-11T00:00:00.000Z',
      dueDate: '2027-01-02T00:00:00.000Z',
      description: 'Hardware Server Rack Transit — Hyderabad to Bengaluru | GSTIN: 36AAACD9921H1Z8',
      amount: '18400.00',
      currency: 'USD',
      assetCode: 'USDC',
      destinationWallet: deccanWallet,
      invoiceFingerprint: 'fp-deccan-1046',
      hasDocument: false,
      fileMimeType: null,
      fileOriginalName: null,
      fileSizeBytes: null,
      lineItems: [
        { description: 'Secure Server Rack Transit & Insurance', quantity: '1', unit_price: '18400.00', line_total: '18400.00' },
      ],
      status: 'NEEDS_CORRECTION',
      createdAt: '2026-12-12T09:40:00.000Z',
      updatedAt: '2026-12-12T10:05:00.000Z',
      vendor: { id: 'v-deccan-03', name: 'Deccan Logistics & Freight', walletAddress: deccanWallet, isApproved: false },
    },
    {
      id: 'inv-2026-1045',
      workspaceId: DEMO_WS_1,
      vendorId: 'v-shakti-04',
      createdBy: USERS.durgesh!.id,
      invoiceNumber: 'INV-2026-1045',
      vendorName: 'Shakti Fiber Tech Pvt Ltd',
      invoiceDate: '2026-12-01T00:00:00.000Z',
      dueDate: '2027-01-05T00:00:00.000Z',
      description: 'Dedicated Backhaul Fiber Lease Q4 2026 | GSTIN: 24AAECS4412P1Z4',
      amount: '68750.00',
      currency: 'USD',
      assetCode: 'USDC',
      destinationWallet: shaktiWallet,
      invoiceFingerprint: 'fp-shakti-1045',
      hasDocument: false,
      fileMimeType: null,
      fileOriginalName: null,
      fileSizeBytes: null,
      lineItems: [
        { description: 'Dedicated Fiber Backhaul Lease (Q4 2026)', quantity: '1', unit_price: '68750.00', line_total: '68750.00' },
      ],
      status: 'CONFIRMED',
      createdAt: '2026-12-02T06:15:00.000Z',
      updatedAt: '2026-12-04T12:35:47.114Z',
      vendor: { id: 'v-shakti-04', name: 'Shakti Fiber Tech Pvt Ltd', walletAddress: shaktiWallet, isApproved: true },
    },
    {
      id: 'inv-2026-1044',
      workspaceId: DEMO_WS_1,
      vendorId: 'v-mumbai-05',
      createdBy: USERS.durgesh!.id,
      invoiceNumber: 'INV-2026-1044',
      vendorName: 'Mumbai Edge Transit',
      invoiceDate: '2026-12-16T00:00:00.000Z',
      dueDate: '2027-01-10T00:00:00.000Z',
      description: 'Western Region CDN & Edge Egress Bandwidth | GSTIN: 27AADCM7730Q1Z9',
      amount: '2500.00',
      currency: 'USD',
      assetCode: 'USDC',
      destinationWallet: mumbaiWallet,
      invoiceFingerprint: 'fp-mumbai-1044',
      hasDocument: false,
      fileMimeType: null,
      fileOriginalName: null,
      fileSizeBytes: null,
      lineItems: [
        { description: 'Edge Transit Egress (Dec 2026)', quantity: '1', unit_price: '2500.00', line_total: '2500.00' },
      ],
      status: 'PAYMENT_PREPARED',
      createdAt: '2026-12-16T14:20:00.000Z',
      updatedAt: '2026-12-19T12:00:00.000Z',
      vendor: { id: 'v-mumbai-05', name: 'Mumbai Edge Transit', walletAddress: mumbaiWallet, isApproved: true },
    },
    {
      id: 'inv-2026-1043',
      workspaceId: DEMO_WS_1,
      vendorId: 'v-karnataka-06',
      createdBy: USERS.arjun!.id,
      invoiceNumber: 'INV-2026-1043',
      vendorName: 'Karnataka Power Data Infra',
      invoiceDate: '2026-11-28T00:00:00.000Z',
      dueDate: '2027-01-12T00:00:00.000Z',
      description: 'Tier-3 Colocation & Power Capacity (Nov 2026) | GSTIN: 29AACCK6109E1Z1',
      amount: '73750.00',
      currency: 'USD',
      assetCode: 'USDC',
      destinationWallet: karnatakaWallet,
      invoiceFingerprint: 'fp-karnataka-1043',
      hasDocument: false,
      fileMimeType: null,
      fileOriginalName: null,
      fileSizeBytes: null,
      lineItems: [
        { description: 'Colocation Rack Allocation (4 Racks)', quantity: '4', unit_price: '14000.00', line_total: '56000.00' },
        { description: 'Metered Power & UPS SLA', quantity: '1', unit_price: '17750.00', line_total: '17750.00' },
      ],
      status: 'CONFIRMED',
      createdAt: '2026-11-29T07:30:00.000Z',
      updatedAt: '2026-12-01T11:42:18.500Z',
      vendor: { id: 'v-karnataka-06', name: 'Karnataka Power Data Infra', walletAddress: karnatakaWallet, isApproved: true },
    },
    {
      id: 'inv-2026-1049',
      workspaceId: DEMO_WS_1,
      vendorId: 'v-bharat-02',
      createdBy: USERS.arjun!.id,
      invoiceNumber: 'INV-2026-1049',
      vendorName: 'Bharat Compute LLP',
      invoiceDate: '2026-12-19T00:00:00.000Z',
      dueDate: '2027-01-18T00:00:00.000Z',
      description: 'High-Availability Postgres Backup Cluster | GSTIN: 27AABFB1244K1Z2',
      amount: '9600.00',
      currency: 'USD',
      assetCode: 'USDC',
      destinationWallet: bharatWallet,
      invoiceFingerprint: 'fp-bharat-1049',
      hasDocument: false,
      fileMimeType: null,
      fileOriginalName: null,
      fileSizeBytes: null,
      lineItems: [
        { description: 'HA Backup Cluster (Annualized Monthly Share)', quantity: '1', unit_price: '9600.00', line_total: '9600.00' },
      ],
      status: 'APPROVED',
      createdAt: '2026-12-19T08:00:00.000Z',
      updatedAt: '2026-12-19T13:10:00.000Z',
      vendor: { id: 'v-bharat-02', name: 'Bharat Compute LLP', walletAddress: bharatWallet, isApproved: true },
    },
  ];

  const extractions: InvoiceExtraction[] = [
    {
      id: 'ext-0842-01',
      invoiceId: 'inv-2026-0842',
      idempotencyKey: 'extract-demo-0842',
      documentSha256: 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3',
      extractionStatus: 'SUCCEEDED',
      extractionMethod: 'hybrid',
      extractedData: {
        vendor_name: 'Kaveri Cloud Systems Pvt Ltd',
        invoice_number: 'INV-2026-0842',
        invoice_date: '2026-12-18',
        due_date: '2027-01-17',
        total_amount: '42850.00',
        currency: 'USD',
        destination_wallet: kaveriWallet,
        line_items: [
          { description: 'Cloud Infrastructure Support & Node Operations (Nov 2026)', line_total: '24500.00' },
          { description: 'Cross-Chain Relayer & Settlement API Maintenance', line_total: '18350.00' },
        ],
      },
      confidenceData: {
        overall: 0.988,
        vendor_name: 0.998,
        invoice_number: 1.0,
        invoice_date: 0.985,
        due_date: 0.982,
        total_amount: 1.0,
        currency: 0.99,
        destination_wallet: 0.964,
      },
      warnings: [],
      provider: 'demo-ocr',
      model: 'pp-ocr-hybrid',
      latencyMs: 642,
      errorMessage: null,
      createdAt: '2026-12-18T10:15:12.000Z',
    },
    {
      id: 'ext-1046-01',
      invoiceId: 'inv-2026-1046',
      idempotencyKey: 'extract-demo-1046',
      documentSha256: 'f82c1fe5ccb19ba61c4c0873d391e987982f019a',
      extractionStatus: 'NEEDS_CORRECTION',
      extractionMethod: 'rapidocr',
      extractedData: {
        vendor_name: 'Deccan Logistics & Freight',
        invoice_number: 'INV-2026-1046',
        invoice_date: '2026-12-11',
        due_date: '2027-01-02',
        total_amount: '18400.00',
        currency: 'USD',
        destination_wallet: deccanWallet,
      },
      confidenceData: {
        overall: 0.68,
        vendor_name: 0.91,
        invoice_number: 0.88,
        invoice_date: 0.72,
        due_date: 0.69,
        total_amount: 0.64,
        destination_wallet: 0.59,
      },
      warnings: [
        'Low OCR confidence (59%) on destination Stellar address — verify character-by-character before saving.',
        'Vendor "Deccan Logistics & Freight" is not yet approved in the workspace registry.',
      ],
      provider: 'demo-ocr',
      model: 'rapidocr-onnxruntime',
      latencyMs: 1184,
      errorMessage: null,
      createdAt: '2026-12-12T09:41:02.000Z',
    },
  ];

  const evaluations: PolicyEvaluation[] = [
    {
      id: 'eval-0842-01',
      workspaceId: DEMO_WS_1,
      invoiceId: 'inv-2026-0842',
      policyId: 'pol-ws-1',
      policyVersion: 3,
      evaluatedBy: USERS.durgesh!.id,
      decision: 'NEEDS_APPROVAL',
      reasonCodes: ['AMOUNT_ABOVE_APPROVAL_THRESHOLD'],
      explanations: [
        { code: 'APPROVED_VENDOR_MATCH', rule: 'vendor_whitelist', outcome: 'PASS', message: 'Kaveri Cloud Systems Pvt Ltd verified in workspace vendor whitelist' },
        { code: 'AMOUNT_WITHIN_LIMIT', rule: 'max_single_payment', outcome: 'PASS', message: '42,850.00 USDC <= 1,00,000.00 USDC single payment limit' },
        { code: 'WALLET_REGISTRY_VERIFIED', rule: 'wallet_match', outcome: 'PASS', message: `Destination ${kaveriWallet.slice(0, 8)}… matches registered vendor treasury account` },
        { code: 'ASSET_ALLOWED', rule: 'asset_allowlist', outcome: 'PASS', message: 'Asset USDC permitted by workspace policy' },
        { code: 'HUMAN_APPROVAL_REQUIRED', rule: 'approval_threshold', outcome: 'APPROVAL_REQUIRED', message: '42,850.00 USDC exceeds 5,000.00 USDC approval threshold' },
      ],
      policySnapshot: { policyId: 'pol-ws-1', policyVersion: 3, maxSinglePaymentLimit: '100000.00', requireApprovalAbove: '5000.00', autoApproveLimit: '0' },
      invoiceAmount: '42850.00',
      invoiceStatusBefore: 'EXTRACTED',
      invoiceStatusAfter: 'READY_FOR_APPROVAL',
      evaluatedAt: '2026-12-18T10:55:00.000Z',
      isStale: false,
    },
    {
      id: 'eval-1046-01',
      workspaceId: DEMO_WS_1,
      invoiceId: 'inv-2026-1046',
      policyId: 'pol-ws-1',
      policyVersion: 3,
      evaluatedBy: USERS.arjun!.id,
      decision: 'BLOCKED',
      reasonCodes: ['VENDOR_NOT_APPROVED', 'LOW_EXTRACTION_CONFIDENCE'],
      explanations: [
        { code: 'VENDOR_NOT_APPROVED', rule: 'vendor_whitelist', outcome: 'FAIL', message: 'Deccan Logistics & Freight has not been approved by a workspace ADMIN' },
        { code: 'AMOUNT_WITHIN_LIMIT', rule: 'max_single_payment', outcome: 'PASS', message: '18,400.00 USDC <= 1,00,000.00 USDC single payment limit' },
        { code: 'EXTRACTION_INCOMPLETE', rule: 'extraction_quality', outcome: 'FAIL', message: 'Latest OCR extraction flagged NEEDS_CORRECTION — human verification required' },
      ],
      policySnapshot: { policyId: 'pol-ws-1', policyVersion: 3, maxSinglePaymentLimit: '100000.00', requireApprovalAbove: '5000.00', autoApproveLimit: '0' },
      invoiceAmount: '18400.00',
      invoiceStatusBefore: 'NEEDS_CORRECTION',
      invoiceStatusAfter: 'BLOCKED',
      evaluatedAt: '2026-12-12T10:05:00.000Z',
      isStale: false,
    },
    {
      id: 'eval-1049-01',
      workspaceId: DEMO_WS_1,
      invoiceId: 'inv-2026-1049',
      policyId: 'pol-ws-1',
      policyVersion: 3,
      evaluatedBy: USERS.arjun!.id,
      decision: 'ALLOWED',
      reasonCodes: [],
      explanations: [
        { code: 'APPROVED_VENDOR_MATCH', rule: 'vendor_whitelist', outcome: 'PASS', message: 'Bharat Compute LLP verified in workspace vendor whitelist' },
        { code: 'AMOUNT_WITHIN_LIMIT', rule: 'max_single_payment', outcome: 'PASS', message: '9,600.00 USDC <= 1,00,000.00 USDC single payment limit' },
        { code: 'WALLET_REGISTRY_VERIFIED', rule: 'wallet_match', outcome: 'PASS', message: `Destination ${bharatWallet.slice(0, 8)}… matches registered vendor treasury account` },
        { code: 'ASSET_ALLOWED', rule: 'asset_allowlist', outcome: 'PASS', message: 'Asset USDC permitted by workspace policy' },
      ],
      policySnapshot: { policyId: 'pol-ws-1', policyVersion: 3, maxSinglePaymentLimit: '100000.00', requireApprovalAbove: '5000.00', autoApproveLimit: '0' },
      invoiceAmount: '9600.00',
      invoiceStatusBefore: 'EXTRACTED',
      invoiceStatusAfter: 'READY_FOR_APPROVAL',
      evaluatedAt: '2026-12-19T08:15:00.000Z',
      isStale: false,
    },
  ];

  const approvals: ApprovalRequest[] = [
    {
      id: 'apr-0842-01',
      workspaceId: DEMO_WS_1,
      invoiceId: 'inv-2026-0842',
      policyEvaluationId: 'eval-0842-01',
      policyVersion: 3,
      requiredApprovals: 1,
      requestedBy: USERS.durgesh!.id,
      approverId: null,
      status: 'PENDING',
      reason: null,
      version: 1,
      decidedAt: null,
      createdAt: '2026-12-18T11:02:00.000Z',
      updatedAt: '2026-12-18T11:02:00.000Z',
      requester: toActor(USERS.durgesh!),
      approver: null,
      invoice: {
        id: 'inv-2026-0842',
        invoiceNumber: 'INV-2026-0842',
        vendorName: 'Kaveri Cloud Systems Pvt Ltd',
        amount: '42850.00',
        currency: 'USD',
        assetCode: 'USDC',
        destinationWallet: kaveriWallet,
        status: 'PENDING_APPROVAL',
      },
      decisions: [],
    },
    {
      id: 'apr-1049-01',
      workspaceId: DEMO_WS_1,
      invoiceId: 'inv-2026-1049',
      policyEvaluationId: 'eval-1049-01',
      policyVersion: 3,
      requiredApprovals: 1,
      requestedBy: USERS.arjun!.id,
      approverId: USERS.khushi!.id,
      status: 'APPROVED',
      reason: 'Matches approved Q4 infra budget.',
      version: 2,
      decidedAt: '2026-12-19T13:10:00.000Z',
      createdAt: '2026-12-19T08:30:00.000Z',
      updatedAt: '2026-12-19T13:10:00.000Z',
      requester: toActor(USERS.arjun!),
      approver: toActor(USERS.khushi!),
      invoice: {
        id: 'inv-2026-1049',
        invoiceNumber: 'INV-2026-1049',
        vendorName: 'Bharat Compute LLP',
        amount: '9600.00',
        currency: 'USD',
        assetCode: 'USDC',
        destinationWallet: bharatWallet,
        status: 'APPROVED',
      },
      decisions: [
        {
          id: 'dec-1049-01',
          approverId: USERS.khushi!.id,
          decision: 'APPROVED',
          reason: 'Matches approved Q4 infra budget.',
          decidedAt: '2026-12-19T13:10:00.000Z',
          approver: toActor(USERS.khushi!),
        },
      ],
    },
  ];

  const payments: Payment[] = [
    {
      id: 'pay-stlr-2026-1045',
      workspaceId: DEMO_WS_1,
      invoiceId: 'inv-2026-1045',
      approvalRequestId: null,
      policyEvaluationId: null,
      policyVersion: 3,
      initiatedBy: USERS.khushi!.id,
      idempotencyKey: 'pay-demo-1045',
      network: 'testnet',
      networkPassphrase: DEMO_TESTNET_PASSPHRASE,
      asset: 'USDC',
      assetIssuer: DEMO_USDC_ISSUER,
      amount: '68750.00',
      sourceWallet: DEMO_SOURCE_WALLET,
      destination: shaktiWallet,
      sequenceNumber: '148922108',
      maxFeeBaseUnits: 100000,
      unsignedXdr: 'AAAAAgAAAAB+A3YQAAAAZAAAAAEAAAABAAAA...',
      preparedTxHash: '8b2e4c9f71a2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c641a0',
      transactionHash: '5c9f96b267dc63d1a89c72054b1f4967341e9821734a782b1d9876543210abcd',
      status: 'CONFIRMED',
      ledger: 62941108,
      failureReason: null,
      receiptData: { feeCharged: '100', memo: 'INV-2026-1045' },
      expiresAt: '2026-12-04T12:40:00.000Z',
      preparedAt: '2026-12-04T12:35:42.102Z',
      submittedAt: '2026-12-04T12:35:45.091Z',
      confirmedAt: '2026-12-04T12:35:47.114Z',
      createdAt: '2026-12-04T12:35:42.102Z',
      updatedAt: '2026-12-04T12:35:47.114Z',
    },
    {
      id: 'pay-stlr-2026-1043',
      workspaceId: DEMO_WS_1,
      invoiceId: 'inv-2026-1043',
      approvalRequestId: null,
      policyEvaluationId: null,
      policyVersion: 3,
      initiatedBy: USERS.khushi!.id,
      idempotencyKey: 'pay-demo-1043',
      network: 'testnet',
      networkPassphrase: DEMO_TESTNET_PASSPHRASE,
      asset: 'USDC',
      assetIssuer: DEMO_USDC_ISSUER,
      amount: '73750.00',
      sourceWallet: DEMO_SOURCE_WALLET,
      destination: karnatakaWallet,
      sequenceNumber: '148811044',
      maxFeeBaseUnits: 100000,
      unsignedXdr: 'AAAAAgAAAAB+A3YQAAAAZAAAAAEAAAACAAAA...',
      preparedTxHash: '4d1a9c3e71b2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c622b8',
      transactionHash: '9a7e41d893bc22f0a12d45887c11e345998ab201f322c44d8190abc1234567ef',
      status: 'CONFIRMED',
      ledger: 62910421,
      failureReason: null,
      receiptData: { feeCharged: '100', memo: 'INV-2026-1043' },
      expiresAt: '2026-12-01T11:45:00.000Z',
      preparedAt: '2026-12-01T11:42:05.000Z',
      submittedAt: '2026-12-01T11:42:12.000Z',
      confirmedAt: '2026-12-01T11:42:18.500Z',
      createdAt: '2026-12-01T11:42:05.000Z',
      updatedAt: '2026-12-01T11:42:18.500Z',
    },
    {
      id: 'pay-stlr-2026-1044',
      workspaceId: DEMO_WS_1,
      invoiceId: 'inv-2026-1044',
      approvalRequestId: null,
      policyEvaluationId: null,
      policyVersion: 3,
      initiatedBy: USERS.durgesh!.id,
      idempotencyKey: 'pay-demo-1044',
      network: 'testnet',
      networkPassphrase: DEMO_TESTNET_PASSPHRASE,
      asset: 'USDC',
      assetIssuer: DEMO_USDC_ISSUER,
      amount: '2500.00',
      sourceWallet: DEMO_SOURCE_WALLET,
      destination: mumbaiWallet,
      sequenceNumber: '149001122',
      maxFeeBaseUnits: 100000,
      unsignedXdr: 'AAAAAgAAAAB+A3YQAAAAZAAAAAEAAAADAAAA...',
      preparedTxHash: '7c3e9a1f28b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b899e1',
      transactionHash: null,
      status: 'PREPARED',
      ledger: null,
      failureReason: null,
      receiptData: null,
      expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
      preparedAt: '2026-12-19T12:00:00.000Z',
      submittedAt: null,
      confirmedAt: null,
      createdAt: '2026-12-19T12:00:00.000Z',
      updatedAt: '2026-12-19T12:00:00.000Z',
    },
  ];

  const receipts: PaymentReceipt[] = [
    {
      receiptId: 'rcpt-1045',
      receiptNumber: 'RCPT-PAYSTLR1045',
      paymentId: 'pay-stlr-2026-1045',
      workspace: { id: DEMO_WS_1, name: 'Bharat Treasury Operations' },
      invoice: {
        id: 'inv-2026-1045',
        invoiceNumber: 'INV-2026-1045',
        invoiceDate: '2026-12-01',
        dueDate: '2027-01-05',
        description: 'Dedicated Backhaul Fiber Lease Q4 2026',
        currency: 'USD',
        assetCode: 'USDC',
        status: 'CONFIRMED',
      },
      vendor: {
        id: 'v-shakti-04',
        name: 'Shakti Fiber Tech Pvt Ltd',
        email: 'treasury@shaktifiber.in',
        walletAddress: shaktiWallet,
        isApproved: true,
      },
      amount: '68750.00',
      asset: 'USDC',
      assetIssuer: DEMO_USDC_ISSUER,
      sourceWallet: DEMO_SOURCE_WALLET,
      destination: shaktiWallet,
      network: 'testnet',
      networkPassphrase: DEMO_TESTNET_PASSPHRASE,
      transactionHash: '5c9f96b267dc63d1a89c72054b1f4967341e9821734a782b1d9876543210abcd',
      ledger: 62941108,
      feeCharged: '100',
      confirmedAt: '2026-12-04T12:35:47.114Z',
      verifiedAt: '2026-12-04T12:35:47.114Z',
      verificationStatus: 'CONFIRMED',
      verificationLabel: 'Confirmed and verified on Stellar Testnet (Demo Record)',
      isConfirmed: true,
      failureReason: null,
      generatedAt: '2026-12-04T12:35:47.500Z',
      updatedAt: '2026-12-04T12:35:47.500Z',
    },
  ];

  const auditEvents: AuditEvent[] = [
    {
      id: 'aud-01',
      workspaceId: DEMO_WS_1,
      actorId: USERS.durgesh!.id,
      actor: toActor(USERS.durgesh!),
      action: 'PAYMENT_PREPARED',
      entityType: 'Payment',
      entityId: 'pay-stlr-2026-1044',
      metadata: { amount: '2500.00', asset: 'USDC' },
      createdAt: '2026-12-19T12:00:00.000Z',
    },
    {
      id: 'aud-02',
      workspaceId: DEMO_WS_1,
      actorId: USERS.khushi!.id,
      actor: toActor(USERS.khushi!),
      action: 'APPROVAL_GRANTED',
      entityType: 'ApprovalRequest',
      entityId: 'apr-1049-01',
      metadata: { invoiceId: 'inv-2026-1049' },
      createdAt: '2026-12-19T13:10:00.000Z',
    },
    {
      id: 'aud-03',
      workspaceId: DEMO_WS_1,
      actorId: USERS.durgesh!.id,
      actor: toActor(USERS.durgesh!),
      action: 'INVOICE_SUBMITTED_FOR_APPROVAL',
      entityType: 'Invoice',
      entityId: 'inv-2026-0842',
      metadata: { amount: '42850.00' },
      createdAt: '2026-12-18T11:02:00.000Z',
    },
    {
      id: 'aud-04',
      workspaceId: DEMO_WS_1,
      actorId: null,
      actor: null,
      action: 'POLICY_EVALUATED_NEEDS_APPROVAL',
      entityType: 'Invoice',
      entityId: 'inv-2026-0842',
      metadata: { policyVersion: 3 },
      createdAt: '2026-12-18T10:55:00.000Z',
    },
    {
      id: 'aud-05',
      workspaceId: DEMO_WS_1,
      actorId: USERS.durgesh!.id,
      actor: toActor(USERS.durgesh!),
      action: 'INVOICE_EXTRACTION_SUCCEEDED',
      entityType: 'Invoice',
      entityId: 'inv-2026-0842',
      metadata: { confidence: 0.988 },
      createdAt: '2026-12-18T10:15:12.000Z',
    },
    {
      id: 'aud-06',
      workspaceId: DEMO_WS_1,
      actorId: USERS.arjun!.id,
      actor: toActor(USERS.arjun!),
      action: 'POLICY_EVALUATED_BLOCKED',
      entityType: 'Invoice',
      entityId: 'inv-2026-1046',
      metadata: { reason: 'VENDOR_NOT_APPROVED' },
      createdAt: '2026-12-12T10:05:00.000Z',
    },
    {
      id: 'aud-07',
      workspaceId: DEMO_WS_1,
      actorId: null,
      actor: null,
      action: 'PAYMENT_CONFIRMED',
      entityType: 'Payment',
      entityId: 'pay-stlr-2026-1045',
      metadata: { ledger: 62941108, invoiceId: 'inv-2026-1045' },
      createdAt: '2026-12-04T12:35:47.114Z',
    },
    {
      id: 'aud-08',
      workspaceId: DEMO_WS_1,
      actorId: USERS.khushi!.id,
      actor: toActor(USERS.khushi!),
      action: 'PAYMENT_SUBMITTED',
      entityType: 'Payment',
      entityId: 'pay-stlr-2026-1045',
      metadata: { invoiceId: 'inv-2026-1045' },
      createdAt: '2026-12-04T12:35:45.091Z',
    },
    {
      id: 'aud-09',
      workspaceId: DEMO_WS_1,
      actorId: USERS.khushi!.id,
      actor: toActor(USERS.khushi!),
      action: 'PAYMENT_PREPARED',
      entityType: 'Payment',
      entityId: 'pay-stlr-2026-1045',
      metadata: { invoiceId: 'inv-2026-1045' },
      createdAt: '2026-12-04T12:35:42.102Z',
    },
    {
      id: 'aud-10',
      workspaceId: DEMO_WS_1,
      actorId: null,
      actor: null,
      action: 'PAYMENT_CONFIRMED',
      entityType: 'Payment',
      entityId: 'pay-stlr-2026-1043',
      metadata: { ledger: 62910421, invoiceId: 'inv-2026-1043' },
      createdAt: '2026-12-01T11:42:18.500Z',
    },
  ];

  const ws1Members: WorkspaceMember[] = [
    { id: 'm-1', workspaceId: DEMO_WS_1, userId: USERS.khushi!.id, role: 'ADMIN', createdAt: '2026-10-12T06:30:00.000Z', user: toActor(USERS.khushi!) },
    { id: 'm-2', workspaceId: DEMO_WS_1, userId: USERS.durgesh!.id, role: 'APPROVER', createdAt: '2026-10-12T06:35:00.000Z', user: toActor(USERS.durgesh!) },
    { id: 'm-3', workspaceId: DEMO_WS_1, userId: USERS.arjun!.id, role: 'REQUESTER', createdAt: '2026-10-18T09:15:00.000Z', user: toActor(USERS.arjun!) },
    { id: 'm-4', workspaceId: DEMO_WS_1, userId: USERS.priya!.id, role: 'VIEWER', createdAt: '2026-11-02T11:20:00.000Z', user: toActor(USERS.priya!) },
  ];

  return {
    currentUser: USERS.khushi!,
    workspaces: [
      { id: DEMO_WS_1, name: 'Bharat Treasury Operations', role: 'ADMIN', joinedAt: '2026-10-12T06:30:00.000Z', createdAt: '2026-10-12T06:30:00.000Z' },
      { id: DEMO_WS_2, name: 'Deccan Infra Ventures', role: 'APPROVER', joinedAt: '2026-11-04T09:00:00.000Z', createdAt: '2026-11-01T09:00:00.000Z' },
    ],
    membersByWs: {
      [DEMO_WS_1]: ws1Members,
      [DEMO_WS_2]: [
        { id: 'm-5', workspaceId: DEMO_WS_2, userId: USERS.khushi!.id, role: 'APPROVER', createdAt: '2026-11-04T09:00:00.000Z', user: toActor(USERS.khushi!) },
        { id: 'm-6', workspaceId: DEMO_WS_2, userId: USERS.durgesh!.id, role: 'ADMIN', createdAt: '2026-11-01T09:00:00.000Z', user: toActor(USERS.durgesh!) },
      ],
    },
    policyByWs: {
      [DEMO_WS_1]: {
        id: 'pol-ws-1',
        workspaceId: DEMO_WS_1,
        autoApproveLimit: '0',
        maxSinglePaymentLimit: '100000.00',
        requireApprovalAbove: '5000.00',
        allowSelfApproval: false,
        requireApprovedVendor: true,
        requireCompleteExtraction: true,
        minApprovers: 1,
        allowedCurrencies: ['USD'],
        allowedAssetCodes: ['USDC'],
        version: 3,
        updatedBy: USERS.khushi!.id,
        createdAt: '2026-10-12T06:30:00.000Z',
        updatedAt: '2026-11-20T09:40:00.000Z',
      },
      [DEMO_WS_2]: {
        id: 'pol-ws-2',
        workspaceId: DEMO_WS_2,
        autoApproveLimit: '0',
        maxSinglePaymentLimit: '50000.00',
        requireApprovalAbove: '2500.00',
        allowSelfApproval: false,
        requireApprovedVendor: true,
        requireCompleteExtraction: true,
        minApprovers: 1,
        allowedCurrencies: ['USD'],
        allowedAssetCodes: ['USDC'],
        version: 1,
        updatedBy: USERS.durgesh!.id,
        createdAt: '2026-11-01T09:00:00.000Z',
        updatedAt: '2026-11-01T09:00:00.000Z',
      },
    },
    vendors,
    invoices,
    extractions,
    evaluations,
    approvals,
    payments,
    receipts,
    auditEvents,
  };
}

const state: DemoState = createInitialState();

function logAudit(action: string, entityType: string, entityId: string, metadata?: Record<string, unknown>) {
  state.auditEvents.unshift({
    id: makeId('aud'),
    workspaceId: currentWorkspaceId(),
    actorId: state.currentUser.id,
    actor: toActor(state.currentUser),
    action,
    entityType,
    entityId,
    metadata: metadata ?? null,
    createdAt: nowIso(),
  });
}

function getPolicy(wsId = currentWorkspaceId()): WorkspacePolicy {
  return state.policyByWs[wsId] ?? state.policyByWs[DEMO_WS_1]!;
}

function buildEvaluationForInvoice(inv: Invoice): PolicyEvaluation {
  const policy = getPolicy(inv.workspaceId);
  const explanations: PolicyEvaluation['explanations'] = [];
  const reasonCodes: string[] = [];
  let blocked = false;
  let needsApproval = false;

  const vendor = inv.vendorId ? state.vendors.find((v) => v.id === inv.vendorId) ?? null : null;
  if (policy.requireApprovedVendor) {
    if (!vendor || !vendor.isApproved) {
      blocked = true;
      reasonCodes.push('VENDOR_NOT_APPROVED');
      explanations.push({
        code: 'VENDOR_NOT_APPROVED',
        rule: 'vendor_whitelist',
        outcome: 'FAIL',
        message: vendor
          ? `${vendor.name} is not approved by a workspace ADMIN`
          : 'No approved vendor linked to this invoice',
      });
    } else {
      explanations.push({
        code: 'APPROVED_VENDOR_MATCH',
        rule: 'vendor_whitelist',
        outcome: 'PASS',
        message: `${vendor.name} verified in workspace vendor whitelist`,
      });
    }
  }

  const amountUnits = inv.amount ? parseDecimalToBaseUnits(inv.amount) : null;
  const maxUnits = parseDecimalToBaseUnits(policy.maxSinglePaymentLimit) ?? 0n;
  const reqUnits = parseDecimalToBaseUnits(policy.requireApprovalAbove) ?? 0n;

  if (amountUnits === null || amountUnits <= 0n) {
    blocked = true;
    reasonCodes.push('MISSING_AMOUNT');
    explanations.push({
      code: 'MISSING_AMOUNT',
      rule: 'invoice_integrity',
      outcome: 'FAIL',
      message: 'Invoice requires a positive monetary amount',
    });
  } else if (amountUnits > maxUnits) {
    blocked = true;
    reasonCodes.push('EXCEEDS_MAX_SINGLE_PAYMENT_LIMIT');
    explanations.push({
      code: 'EXCEEDS_MAX_SINGLE_PAYMENT_LIMIT',
      rule: 'max_single_payment',
      outcome: 'FAIL',
      message: `${formatBaseUnitsDisplay(amountUnits)} USDC exceeds ${policy.maxSinglePaymentLimit} USDC cap`,
    });
  } else {
    explanations.push({
      code: 'AMOUNT_WITHIN_LIMIT',
      rule: 'max_single_payment',
      outcome: 'PASS',
      message: `${formatBaseUnitsDisplay(amountUnits)} USDC <= ${policy.maxSinglePaymentLimit} USDC single payment limit`,
    });
    if (amountUnits > reqUnits) {
      needsApproval = true;
      reasonCodes.push('AMOUNT_ABOVE_APPROVAL_THRESHOLD');
      explanations.push({
        code: 'HUMAN_APPROVAL_REQUIRED',
        rule: 'approval_threshold',
        outcome: 'APPROVAL_REQUIRED',
        message: `${formatBaseUnitsDisplay(amountUnits)} USDC exceeds ${policy.requireApprovalAbove} USDC approval threshold`,
      });
    }
  }

  if (inv.destinationWallet) {
    if (vendor && vendor.walletAddress === inv.destinationWallet) {
      explanations.push({
        code: 'WALLET_REGISTRY_VERIFIED',
        rule: 'wallet_match',
        outcome: 'PASS',
        message: `Destination ${inv.destinationWallet.slice(0, 8)}… matches registered vendor treasury account`,
      });
    } else if (vendor && vendor.walletAddress !== inv.destinationWallet) {
      blocked = true;
      reasonCodes.push('WALLET_MISMATCH');
      explanations.push({
        code: 'WALLET_MISMATCH',
        rule: 'wallet_match',
        outcome: 'FAIL',
        message: 'Destination wallet does not match registered vendor wallet address',
      });
    }
  }

  if (policy.allowedAssetCodes && !policy.allowedAssetCodes.includes(inv.assetCode.toUpperCase())) {
    blocked = true;
    reasonCodes.push('ASSET_NOT_ALLOWED');
    explanations.push({
      code: 'ASSET_NOT_ALLOWED',
      rule: 'asset_allowlist',
      outcome: 'FAIL',
      message: `Asset ${inv.assetCode} is not permitted by workspace policy`,
    });
  } else {
    explanations.push({
      code: 'ASSET_ALLOWED',
      rule: 'asset_allowlist',
      outcome: 'PASS',
      message: `Asset ${inv.assetCode} permitted by workspace policy`,
    });
  }

  const decision = blocked ? 'BLOCKED' : needsApproval ? 'NEEDS_APPROVAL' : 'ALLOWED';
  const before = inv.status;
  const after: InvoiceStatus = blocked ? 'BLOCKED' : 'READY_FOR_APPROVAL';
  inv.status = after;
  inv.updatedAt = nowIso();

  const ev: PolicyEvaluation = {
    id: makeId('eval'),
    workspaceId: inv.workspaceId,
    invoiceId: inv.id,
    policyId: policy.id,
    policyVersion: policy.version,
    evaluatedBy: state.currentUser.id,
    decision,
    reasonCodes,
    explanations,
    policySnapshot: {
      policyId: policy.id,
      policyVersion: policy.version,
      maxSinglePaymentLimit: policy.maxSinglePaymentLimit,
      requireApprovalAbove: policy.requireApprovalAbove,
      autoApproveLimit: policy.autoApproveLimit,
    },
    invoiceAmount: inv.amount,
    invoiceStatusBefore: before,
    invoiceStatusAfter: after,
    evaluatedAt: nowIso(),
    isStale: false,
  };
  state.evaluations = [ev, ...state.evaluations.filter((e) => e.invoiceId !== inv.id)];
  logAudit(`POLICY_EVALUATED_${decision}`, 'Invoice', inv.id, { policyVersion: policy.version });
  return ev;
}

export const demoApi = {
  health: {
    check: async (): Promise<HealthResponse> => ({
      status: 'ok',
      service: 'orbitops-demo-mode',
      environment: 'demo',
      uptimeSeconds: 3600,
      timestamp: nowIso(),
      checks: { database: { status: 'up', latencyMs: 1 } },
    }),
  },

  auth: {
    login: async (payload: { email: string; password: string }): Promise<AuthSessionResponse> => {
      await delay(180);
      const email = payload.email.trim().toLowerCase();
      const matched = Object.values(USERS).find((u) => u.email === email);
      state.currentUser = matched ?? {
        ...USERS.khushi!,
        email: payload.email.trim() || 'khushi@company.in',
      };
      return {
        user: state.currentUser,
        workspaces: state.workspaces.map((w) => ({
          workspaceId: w.id,
          name: w.name,
          role: w.role,
          joinedAt: w.joinedAt,
        })),
        accessToken: 'demo-mode-jwt-token',
        tokenType: 'Bearer',
        expiresIn: '1d',
      };
    },
    register: async (payload: {
      name: string;
      email: string;
      password: string;
      workspaceName?: string;
    }): Promise<AuthSessionResponse> => {
      await delay(200);
      state.currentUser = {
        id: USERS.khushi!.id,
        name: payload.name.trim() || 'Khushi Rathore',
        email: payload.email.trim() || 'khushi@company.in',
        createdAt: nowIso(),
      };
      if (payload.workspaceName?.trim()) {
        const target = state.workspaces[0];
        if (target) target.name = payload.workspaceName.trim();
      }
      return {
        user: state.currentUser,
        workspaces: state.workspaces.map((w) => ({
          workspaceId: w.id,
          name: w.name,
          role: w.role,
          joinedAt: w.joinedAt,
        })),
        accessToken: 'demo-mode-jwt-token',
        tokenType: 'Bearer',
        expiresIn: '1d',
      };
    },
    me: async (): Promise<AuthMeResponse> => {
      await delay(80);
      return {
        user: state.currentUser,
        workspaces: state.workspaces.map((w) => ({
          workspaceId: w.id,
          name: w.name,
          role: w.role,
          joinedAt: w.joinedAt,
        })),
      };
    },
  },

  workspaces: {
    list: async (): Promise<WorkspaceListItem[]> => {
      await delay(90);
      return [...state.workspaces];
    },
    create: async (payload: { name: string }): Promise<WorkspaceListItem> => {
      await delay(140);
      const ws: WorkspaceListItem = {
        id: makeId('ws'),
        name: payload.name,
        role: 'ADMIN',
        joinedAt: nowIso(),
        createdAt: nowIso(),
      };
      state.workspaces.push(ws);
      state.membersByWs[ws.id] = [
        { id: makeId('m'), workspaceId: ws.id, userId: state.currentUser.id, role: 'ADMIN', createdAt: nowIso(), user: toActor(state.currentUser) },
      ];
      state.policyByWs[ws.id] = {
        ...getPolicy(DEMO_WS_1),
        id: makeId('pol'),
        workspaceId: ws.id,
        version: 1,
        updatedAt: nowIso(),
      };
      return ws;
    },
    detail: async (workspaceId: string): Promise<WorkspaceDetail> => {
      await delay(80);
      const ws = state.workspaces.find((w) => w.id === workspaceId) ?? state.workspaces[0]!;
      const policy = getPolicy(ws.id);
      return {
        id: ws.id,
        name: ws.name,
        role: ws.role,
        createdBy: state.currentUser.id,
        createdAt: ws.createdAt,
        updatedAt: ws.createdAt,
        memberCount: (state.membersByWs[ws.id] ?? []).length,
        policy: {
          autoApproveLimit: policy.autoApproveLimit,
          maxSinglePaymentLimit: policy.maxSinglePaymentLimit,
          requireApprovalAbove: policy.requireApprovalAbove,
          allowSelfApproval: policy.allowSelfApproval,
        },
      };
    },
    members: async (workspaceId: string): Promise<WorkspaceMember[]> => {
      await delay(80);
      return [...(state.membersByWs[workspaceId] ?? state.membersByWs[DEMO_WS_1] ?? [])];
    },
    addMember: async (workspaceId: string, payload: { email: string; role: WorkspaceRole }): Promise<WorkspaceMember> => {
      await delay(120);
      const member: WorkspaceMember = {
        id: makeId('m'),
        workspaceId,
        userId: makeId('u'),
        role: payload.role,
        createdAt: nowIso(),
        user: { id: makeId('u'), name: payload.email.split('@')[0] || 'Member', email: payload.email },
      };
      state.membersByWs[workspaceId] = [...(state.membersByWs[workspaceId] ?? []), member];
      return member;
    },
    updateMemberRole: async (workspaceId: string, memberId: string, role: WorkspaceRole): Promise<WorkspaceMember> => {
      await delay(100);
      const list = state.membersByWs[workspaceId] ?? [];
      const found = list.find((m) => m.id === memberId);
      if (!found) throw new Error('Member not found');
      found.role = role;
      return { ...found };
    },
    removeMember: async (workspaceId: string, memberId: string): Promise<{ removed: boolean }> => {
      await delay(100);
      state.membersByWs[workspaceId] = (state.membersByWs[workspaceId] ?? []).filter((m) => m.id !== memberId);
      return { removed: true };
    },
  },

  policies: {
    get: async (): Promise<WorkspacePolicy> => {
      await delay(90);
      return { ...getPolicy() };
    },
    update: async (payload: UpdateWorkspacePolicyPayload): Promise<WorkspacePolicy> => {
      await delay(150);
      const wsId = currentWorkspaceId();
      const prev = getPolicy(wsId);
      const next: WorkspacePolicy = {
        ...prev,
        ...payload,
        version: prev.version + 1,
        updatedBy: state.currentUser.id,
        updatedAt: nowIso(),
      };
      state.policyByWs[wsId] = next;
      state.evaluations = state.evaluations.map((e) =>
        e.workspaceId === wsId ? { ...e, isStale: true } : e,
      );
      logAudit('POLICY_UPDATED', 'WorkspacePolicy', next.id, { version: next.version });
      return { ...next };
    },
  },

  vendors: {
    list: async (params?: { isApproved?: boolean; search?: string }): Promise<Vendor[]> => {
      await delay(90);
      const wsId = currentWorkspaceId();
      return state.vendors.filter((v) => {
        if (v.workspaceId !== wsId) return false;
        if (params?.isApproved !== undefined && v.isApproved !== params.isApproved) return false;
        if (params?.search) {
          const q = params.search.toLowerCase();
          return (
            v.name.toLowerCase().includes(q) ||
            v.walletAddress.toLowerCase().includes(q) ||
            (v.email ?? '').toLowerCase().includes(q)
          );
        }
        return true;
      });
    },
    get: async (id: string): Promise<Vendor> => {
      const v = state.vendors.find((x) => x.id === id);
      if (!v) throw new Error('Vendor not found');
      return { ...v };
    },
    create: async (payload: CreateVendorPayload): Promise<Vendor> => {
      await delay(140);
      const v: Vendor = {
        id: makeId('v'),
        workspaceId: currentWorkspaceId(),
        name: payload.name,
        email: payload.email ?? null,
        contactDetails: payload.contactDetails ?? null,
        walletAddress: payload.walletAddress,
        isApproved: false,
        approvedBy: null,
        approvedAt: null,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
      state.vendors.unshift(v);
      logAudit('VENDOR_CREATED', 'Vendor', v.id, { name: v.name });
      return { ...v };
    },
    update: async (id: string, payload: UpdateVendorPayload): Promise<Vendor> => {
      await delay(120);
      const v = state.vendors.find((x) => x.id === id);
      if (!v) throw new Error('Vendor not found');
      if (payload.name !== undefined) v.name = payload.name;
      if (payload.email !== undefined) v.email = payload.email;
      if (payload.contactDetails !== undefined) v.contactDetails = payload.contactDetails;
      if (payload.walletAddress !== undefined) v.walletAddress = payload.walletAddress;
      if (payload.isApproved !== undefined) {
        v.isApproved = payload.isApproved;
        v.approvedBy = payload.isApproved ? state.currentUser.id : null;
        v.approvedAt = payload.isApproved ? nowIso() : null;
      }
      v.updatedAt = nowIso();
      for (const inv of state.invoices) {
        if (inv.vendorId === v.id && inv.vendor) {
          inv.vendor = { id: v.id, name: v.name, walletAddress: v.walletAddress, isApproved: v.isApproved };
        }
      }
      logAudit(payload.isApproved ? 'VENDOR_APPROVED' : 'VENDOR_UPDATED', 'Vendor', v.id);
      return { ...v };
    },
    delete: async (id: string): Promise<{ deleted: boolean }> => {
      await delay(120);
      state.vendors = state.vendors.filter((v) => v.id !== id);
      return { deleted: true };
    },
  },

  invoices: {
    list: async (params?: { status?: InvoiceStatus; vendorId?: string }): Promise<Invoice[]> => {
      await delay(100);
      const wsId = currentWorkspaceId();
      return state.invoices.filter((inv) => {
        if (inv.workspaceId !== wsId) return false;
        if (params?.status && inv.status !== params.status) return false;
        if (params?.vendorId && inv.vendorId !== params.vendorId) return false;
        return true;
      });
    },
    get: async (id: string): Promise<Invoice> => {
      await delay(80);
      const inv = state.invoices.find((i) => i.id === id);
      if (!inv) throw new Error('Invoice not found in demo dataset.');
      return { ...inv };
    },
    create: async (payload: CreateInvoicePayload): Promise<Invoice> => {
      await delay(150);
      const vendor = payload.vendorId ? state.vendors.find((v) => v.id === payload.vendorId) ?? null : null;
      const inv: Invoice = {
        id: makeId('inv'),
        workspaceId: currentWorkspaceId(),
        vendorId: payload.vendorId ?? null,
        createdBy: state.currentUser.id,
        invoiceNumber: payload.invoiceNumber ?? null,
        vendorName: payload.vendorName ?? vendor?.name ?? null,
        invoiceDate: payload.invoiceDate ?? null,
        dueDate: payload.dueDate ?? null,
        description: payload.description ?? null,
        amount: payload.amount ?? null,
        currency: payload.currency ?? 'USD',
        assetCode: payload.assetCode ?? 'USDC',
        destinationWallet: payload.destinationWallet ?? vendor?.walletAddress ?? null,
        invoiceFingerprint: makeId('fp'),
        hasDocument: false,
        fileMimeType: null,
        fileOriginalName: null,
        fileSizeBytes: null,
        lineItems: [],
        status: 'DRAFT',
        createdAt: nowIso(),
        updatedAt: nowIso(),
        vendor: vendor ? { id: vendor.id, name: vendor.name, walletAddress: vendor.walletAddress, isApproved: vendor.isApproved } : null,
      };
      state.invoices.unshift(inv);
      logAudit('INVOICE_CREATED', 'Invoice', inv.id, { invoiceNumber: inv.invoiceNumber });
      return { ...inv };
    },
    update: async (id: string, payload: UpdateInvoicePayload): Promise<Invoice> => {
      await delay(120);
      const inv = state.invoices.find((i) => i.id === id);
      if (!inv) throw new Error('Invoice not found');
      if (payload.vendorId !== undefined) {
        inv.vendorId = payload.vendorId;
        const v = payload.vendorId ? state.vendors.find((x) => x.id === payload.vendorId) ?? null : null;
        inv.vendor = v ? { id: v.id, name: v.name, walletAddress: v.walletAddress, isApproved: v.isApproved } : null;
      }
      if (payload.vendorName !== undefined) inv.vendorName = payload.vendorName;
      if (payload.invoiceNumber !== undefined) inv.invoiceNumber = payload.invoiceNumber;
      if (payload.amount !== undefined) inv.amount = payload.amount;
      if (payload.currency !== undefined) inv.currency = payload.currency;
      if (payload.assetCode !== undefined) inv.assetCode = payload.assetCode;
      if (payload.destinationWallet !== undefined) inv.destinationWallet = payload.destinationWallet;
      if (payload.invoiceDate !== undefined) inv.invoiceDate = payload.invoiceDate;
      if (payload.dueDate !== undefined) inv.dueDate = payload.dueDate;
      if (payload.description !== undefined) inv.description = payload.description;
      inv.updatedAt = nowIso();
      logAudit('INVOICE_UPDATED', 'Invoice', inv.id);
      return { ...inv };
    },
    delete: async (id: string): Promise<{ deleted: boolean }> => {
      await delay(100);
      state.invoices = state.invoices.filter((i) => i.id !== id);
      return { deleted: true };
    },
    uploadDocument: async (id: string, file: File): Promise<Invoice> => {
      await delay(200);
      const inv = state.invoices.find((i) => i.id === id);
      if (!inv) throw new Error('Invoice not found');
      inv.fileOriginalName = file.name;
      inv.fileMimeType = file.type || 'application/pdf';
      inv.fileSizeBytes = file.size;
      inv.hasDocument = false; // Keep structured datasheet preview clean in demo mode
      inv.updatedAt = nowIso();
      logAudit('INVOICE_DOCUMENT_UPLOADED', 'Invoice', inv.id, { fileName: file.name });
      return { ...inv };
    },
    fetchDocument: async () => {
      return {
        blob: new Blob(['OrbitOps demo mode preview'], { type: 'text/plain' }),
        contentType: 'text/plain',
        filename: 'demo-invoice.txt',
      };
    },
    extract: async (id: string): Promise<ExtractInvoiceResult> => {
      await delay(350);
      const inv = state.invoices.find((i) => i.id === id);
      if (!inv) throw new Error('Invoice not found');
      const kaveri = state.vendors[0]!;
      inv.vendorId = inv.vendorId ?? kaveri.id;
      inv.vendorName = inv.vendorName ?? kaveri.name;
      inv.vendor = { id: kaveri.id, name: kaveri.name, walletAddress: kaveri.walletAddress, isApproved: kaveri.isApproved };
      inv.invoiceNumber = inv.invoiceNumber ?? `INV-DEMO-${Math.floor(1000 + Math.random() * 8999)}`;
      inv.amount = inv.amount ?? '15400.00';
      inv.invoiceDate = inv.invoiceDate ?? '2026-12-19T00:00:00.000Z';
      inv.dueDate = inv.dueDate ?? '2027-01-18T00:00:00.000Z';
      inv.destinationWallet = inv.destinationWallet ?? kaveri.walletAddress;
      inv.status = 'EXTRACTED';
      const extraction: InvoiceExtraction = {
        id: makeId('ext'),
        invoiceId: inv.id,
        idempotencyKey: makeId('idem'),
        documentSha256: 'demo-sha256-sample',
        extractionStatus: 'SUCCEEDED',
        extractionMethod: 'hybrid',
        extractedData: {
          vendor_name: inv.vendorName,
          invoice_number: inv.invoiceNumber,
          total_amount: inv.amount,
          currency: inv.currency,
          destination_wallet: inv.destinationWallet,
        },
        confidenceData: {
          overall: 0.962,
          vendor_name: 0.98,
          invoice_number: 0.99,
          total_amount: 0.97,
          invoice_date: 0.95,
          due_date: 0.94,
          destination_wallet: 0.93,
        },
        warnings: [],
        provider: 'demo-ocr',
        model: 'demo-extractor',
        latencyMs: 340,
        errorMessage: null,
        createdAt: nowIso(),
      };
      state.extractions.unshift(extraction);
      logAudit('INVOICE_EXTRACTION_SUCCEEDED', 'Invoice', inv.id, { provider: 'demo-ocr' });
      return { invoice: { ...inv }, extraction, idempotentReplay: false };
    },
    extractions: async (id: string): Promise<InvoiceExtraction[]> => {
      return state.extractions.filter((e) => e.invoiceId === id);
    },
    evaluate: async (id: string): Promise<PolicyEvaluation> => {
      await delay(140);
      const inv = state.invoices.find((i) => i.id === id);
      if (!inv) throw new Error('Invoice not found');
      return buildEvaluationForInvoice(inv);
    },
    evaluation: async (id: string): Promise<PolicyEvaluation | null> => {
      return state.evaluations.find((e) => e.invoiceId === id) ?? null;
    },
    submitForApproval: async (id: string): Promise<ApprovalRequest> => {
      await delay(150);
      const inv = state.invoices.find((i) => i.id === id);
      if (!inv) throw new Error('Invoice not found');
      inv.status = 'PENDING_APPROVAL';
      inv.updatedAt = nowIso();
      const req: ApprovalRequest = {
        id: makeId('apr'),
        workspaceId: inv.workspaceId,
        invoiceId: inv.id,
        policyEvaluationId: state.evaluations.find((e) => e.invoiceId === inv.id)?.id ?? null,
        policyVersion: getPolicy(inv.workspaceId).version,
        requiredApprovals: 1,
        requestedBy: state.currentUser.id,
        approverId: null,
        status: 'PENDING',
        reason: null,
        version: 1,
        decidedAt: null,
        createdAt: nowIso(),
        updatedAt: nowIso(),
        requester: toActor(state.currentUser),
        approver: null,
        invoice: {
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          vendorName: inv.vendorName,
          amount: inv.amount,
          currency: inv.currency,
          assetCode: inv.assetCode,
          destinationWallet: inv.destinationWallet,
          status: inv.status,
        },
        decisions: [],
      };
      state.approvals.unshift(req);
      logAudit('INVOICE_SUBMITTED_FOR_APPROVAL', 'Invoice', inv.id);
      return req;
    },
    history: async (id: string): Promise<InvoiceTraceabilityHistory> => {
      const inv = state.invoices.find((i) => i.id === id);
      if (!inv) throw new Error('Invoice not found');
      const relatedPayments = state.payments.filter((p) => p.invoiceId === id);
      const relatedAudit = state.auditEvents.filter(
        (ev) => ev.entityId === id || relatedPayments.some((p) => p.id === ev.entityId),
      );
      return {
        invoice: {
          ...inv,
          policyStatus: null,
          policyReason: null,
          version: 1,
          creator: toActor(USERS.durgesh!),
        },
        vendor: inv.vendor
          ? {
              ...inv.vendor,
              email: null,
              approvedBy: USERS.khushi!.id,
              approvedAt: inv.createdAt,
              createdAt: inv.createdAt,
            }
          : null,
        extractions: state.extractions
          .filter((e) => e.invoiceId === id)
          .map((e) => ({
            id: e.id,
            extractionStatus: e.extractionStatus,
            extractionMethod: e.extractionMethod,
            provider: e.provider,
            model: e.model,
            warnings: e.warnings,
            errorMessage: e.errorMessage,
            createdAt: e.createdAt,
          })),
        policyEvaluations: [],
        approvalRequests: [],
        payments: [],
        auditEvents: relatedAudit.map((ev) => ({
          id: ev.id,
          action: ev.action,
          entityType: ev.entityType,
          entityId: ev.entityId,
          actorId: ev.actorId,
          actor: ev.actor,
          metadata: ev.metadata,
          createdAt: ev.createdAt,
        })),
        traceabilityChain: {
          invoiceId: inv.id,
          latestExtractionId: state.extractions.find((e) => e.invoiceId === id)?.id ?? null,
          latestPolicyEvaluationId: state.evaluations.find((e) => e.invoiceId === id)?.id ?? null,
          latestApprovalRequestId: state.approvals.find((a) => a.invoiceId === id)?.id ?? null,
          latestPaymentId: relatedPayments[0]?.id ?? null,
          latestTransactionHash: relatedPayments[0]?.transactionHash ?? null,
          latestReceiptId: state.receipts.find((r) => r.invoice.id === id)?.receiptId ?? null,
          latestReceiptNumber: state.receipts.find((r) => r.invoice.id === id)?.receiptNumber ?? null,
          isPaymentConfirmed: relatedPayments.some((p) => p.status === 'CONFIRMED'),
        },
      };
    },
  },

  approvals: {
    pending: async (): Promise<ApprovalRequest[]> => {
      await delay(80);
      const wsId = currentWorkspaceId();
      return state.approvals.filter((a) => a.workspaceId === wsId && a.status === 'PENDING');
    },
    history: async (params?: { invoiceId?: string; status?: string }): Promise<ApprovalRequest[]> => {
      await delay(80);
      const wsId = currentWorkspaceId();
      return state.approvals.filter((a) => {
        if (a.workspaceId !== wsId) return false;
        if (params?.invoiceId && a.invoiceId !== params.invoiceId) return false;
        if (params?.status && a.status !== params.status) return false;
        return true;
      });
    },
    get: async (id: string): Promise<ApprovalRequest> => {
      const a = state.approvals.find((x) => x.id === id);
      if (!a) throw new Error('Approval request not found');
      return { ...a };
    },
    approve: async (id: string, reason?: string): Promise<ApprovalRequest> => {
      await delay(140);
      const a = state.approvals.find((x) => x.id === id);
      if (!a) throw new Error('Approval request not found');
      a.status = 'APPROVED';
      a.approverId = state.currentUser.id;
      a.approver = toActor(state.currentUser);
      a.reason = reason ?? 'Approved in demo review';
      a.decidedAt = nowIso();
      a.updatedAt = nowIso();
      a.decisions.push({
        id: makeId('dec'),
        approverId: state.currentUser.id,
        decision: 'APPROVED',
        reason: a.reason,
        decidedAt: nowIso(),
        approver: toActor(state.currentUser),
      });
      const inv = state.invoices.find((i) => i.id === a.invoiceId);
      if (inv) {
        inv.status = 'APPROVED';
        a.invoice.status = 'APPROVED';
      }
      logAudit('APPROVAL_GRANTED', 'ApprovalRequest', a.id, { invoiceId: a.invoiceId });
      return { ...a };
    },
    reject: async (id: string, reason: string): Promise<ApprovalRequest> => {
      await delay(140);
      const a = state.approvals.find((x) => x.id === id);
      if (!a) throw new Error('Approval request not found');
      a.status = 'REJECTED';
      a.approverId = state.currentUser.id;
      a.approver = toActor(state.currentUser);
      a.reason = reason;
      a.decidedAt = nowIso();
      a.updatedAt = nowIso();
      const inv = state.invoices.find((i) => i.id === a.invoiceId);
      if (inv) {
        inv.status = 'REJECTED';
        a.invoice.status = 'REJECTED';
      }
      logAudit('APPROVAL_REJECTED', 'ApprovalRequest', a.id, { reason });
      return { ...a };
    },
  },

  stellar: {
    config: async (): Promise<StellarConfig> => ({
      network: 'testnet',
      networkPassphrase: DEMO_TESTNET_PASSPHRASE,
      horizonUrl: 'https://horizon-testnet.stellar.org',
      rpcUrl: 'https://soroban-testnet.stellar.org',
      usdcAssetCode: 'USDC',
      usdcIssuer: DEMO_USDC_ISSUER,
      usdcAssetId: 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA',
      txTimeoutSeconds: 180,
      maxFeeBaseUnits: 100000,
    }),
    checkAccounts: async (payload: {
      sourceWallet: string;
      destinationWallet?: string;
    }): Promise<StellarAccountCheckResponse> => {
      await delay(200);
      return {
        ready: true,
        issues: [],
        asset: { valid: true, exists: true, code: 'USDC', issuer: DEMO_USDC_ISSUER },
        source: {
          publicKey: payload.sourceWallet,
          exists: true,
          xlmBalance: '9820.50',
          xlmAvailableForFee: '9818.50',
          hasUsdcTrustline: true,
          usdcAuthorized: true,
          usdcBalance: '250000.00',
          usdcAvailableToSend: '250000.00',
        },
        destination: payload.destinationWallet
          ? {
              publicKey: payload.destinationWallet,
              exists: true,
              hasUsdcTrustline: true,
              usdcAuthorized: true,
              usdcBalance: '42500.00',
            }
          : null,
      };
    },
  },

  payments: {
    list: async (params?: { invoiceId?: string; status?: PaymentStatus }): Promise<Payment[]> => {
      await delay(90);
      const wsId = currentWorkspaceId();
      return state.payments.filter((p) => {
        if (p.workspaceId !== wsId) return false;
        if (params?.invoiceId && p.invoiceId !== params.invoiceId) return false;
        if (params?.status && p.status !== params.status) return false;
        return true;
      });
    },
    get: async (id: string): Promise<Payment> => {
      await delay(80);
      const p = state.payments.find((x) => x.id === id);
      if (!p) throw new Error('Payment not found');
      return { ...p };
    },
    prepare: async (invoiceId: string, sourceWallet: string): Promise<PreparePaymentResult> => {
      await delay(180);
      const inv = state.invoices.find((i) => i.id === invoiceId);
      if (!inv) throw new Error('Invoice not found');
      const payment: Payment = {
        id: makeId('pay-stlr'),
        workspaceId: inv.workspaceId,
        invoiceId: inv.id,
        approvalRequestId: state.approvals.find((a) => a.invoiceId === inv.id)?.id ?? null,
        policyEvaluationId: state.evaluations.find((e) => e.invoiceId === inv.id)?.id ?? null,
        policyVersion: getPolicy(inv.workspaceId).version,
        initiatedBy: state.currentUser.id,
        idempotencyKey: makeId('idem'),
        network: 'testnet',
        networkPassphrase: DEMO_TESTNET_PASSPHRASE,
        asset: inv.assetCode,
        assetIssuer: DEMO_USDC_ISSUER,
        amount: inv.amount ?? '0',
        sourceWallet,
        destination: inv.destinationWallet ?? '',
        sequenceNumber: String(149001200 + state.payments.length),
        maxFeeBaseUnits: 100000,
        unsignedXdr: 'AAAAAgAAAAB+A3YQAAAAZAAAAAEAAAAGDEMO==',
        preparedTxHash: '2a1b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0fdemo',
        transactionHash: null,
        status: 'PREPARED',
        ledger: null,
        failureReason: null,
        receiptData: null,
        expiresAt: new Date(Date.now() + 180_000).toISOString(),
        preparedAt: nowIso(),
        submittedAt: null,
        confirmedAt: null,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      };
      inv.status = 'PAYMENT_PREPARED';
      state.payments.unshift(payment);
      logAudit('PAYMENT_PREPARED', 'Payment', payment.id, { invoiceId: inv.id, amount: payment.amount });
      return { payment, idempotentReplay: false };
    },
    submit: async (paymentId: string): Promise<Payment> => {
      await delay(200);
      const p = state.payments.find((x) => x.id === paymentId);
      if (!p) throw new Error('Payment not found');
      p.status = 'SUBMITTED';
      p.submittedAt = nowIso();
      p.transactionHash = 'demo7c3e9a1f28b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f61234';
      logAudit('PAYMENT_SUBMITTED', 'Payment', p.id);
      return { ...p };
    },
    verify: async (paymentId: string): Promise<VerifyPaymentResult> => {
      await delay(180);
      const p = state.payments.find((x) => x.id === paymentId);
      if (!p) throw new Error('Payment not found');
      if (p.status === 'SUBMITTED') {
        p.status = 'CONFIRMED';
        p.ledger = 62948902;
        p.confirmedAt = nowIso();
        const inv = state.invoices.find((i) => i.id === p.invoiceId);
        if (inv) inv.status = 'CONFIRMED';
        logAudit('PAYMENT_CONFIRMED', 'Payment', p.id, { ledger: p.ledger });
      }
      return {
        payment: { ...p },
        verification: {
          verified: p.status === 'CONFIRMED',
          networkFound: Boolean(p.transactionHash),
          ledger: p.ledger,
          reason: p.status === 'CONFIRMED' ? 'Confirmed in demo mode.' : 'Awaiting submission.',
        },
      };
    },
    receipt: async (paymentId: string): Promise<PaymentReceipt> => {
      const existing = state.receipts.find((r) => r.paymentId === paymentId);
      if (existing) return existing;
      const p = state.payments.find((x) => x.id === paymentId);
      if (!p) throw new Error('Payment not found');
      const inv = state.invoices.find((i) => i.id === p.invoiceId);
      const receipt: PaymentReceipt = {
        receiptId: makeId('rcpt'),
        receiptNumber: `RCPT-${paymentId.slice(0, 8).toUpperCase()}`,
        paymentId: p.id,
        workspace: { id: p.workspaceId, name: state.workspaces.find((w) => w.id === p.workspaceId)?.name ?? 'Demo Workspace' },
        invoice: {
          id: p.invoiceId,
          invoiceNumber: inv?.invoiceNumber ?? null,
          invoiceDate: inv?.invoiceDate ?? null,
          dueDate: inv?.dueDate ?? null,
          description: inv?.description ?? null,
          currency: inv?.currency ?? 'USD',
          assetCode: p.asset,
          status: inv?.status ?? p.status,
        },
        vendor: {
          id: inv?.vendorId ?? null,
          name: inv?.vendorName ?? null,
          email: null,
          walletAddress: p.destination,
          isApproved: inv?.vendor?.isApproved ?? false,
        },
        amount: p.amount,
        asset: p.asset,
        assetIssuer: p.assetIssuer,
        sourceWallet: p.sourceWallet,
        destination: p.destination,
        network: p.network,
        networkPassphrase: p.networkPassphrase,
        transactionHash: p.transactionHash,
        ledger: p.ledger,
        feeCharged: p.status === 'CONFIRMED' ? '100' : null,
        confirmedAt: p.confirmedAt,
        verifiedAt: p.confirmedAt,
        verificationStatus: p.status === 'CONFIRMED' ? 'CONFIRMED' : p.status === 'SUBMITTED' ? 'SUBMITTED' : 'PENDING',
        verificationLabel:
          p.status === 'CONFIRMED'
            ? 'Confirmed on Stellar Testnet (Demo Record)'
            : 'Unconfirmed demo payment preview',
        isConfirmed: p.status === 'CONFIRMED',
        failureReason: p.failureReason,
        generatedAt: nowIso(),
        updatedAt: nowIso(),
      };
      return receipt;
    },
    downloadReceiptPdf: async (paymentId: string) => ({
      blob: new Blob([`OrbitOps Demo Receipt for payment ${paymentId}`], { type: 'text/plain' }),
      contentType: 'text/plain',
      filename: `orbitops-demo-receipt-${paymentId.slice(0, 8)}.txt`,
    }),
  },

  audit: {
    list: async (params?: {
      action?: string;
      entityType?: string;
      page?: number;
      limit?: number;
    }): Promise<AuditListResponse> => {
      await delay(90);
      const wsId = currentWorkspaceId();
      const filtered = state.auditEvents.filter((ev) => {
        if (ev.workspaceId !== wsId) return false;
        if (params?.action && !ev.action.toUpperCase().includes(params.action.toUpperCase())) return false;
        if (params?.entityType && ev.entityType !== params.entityType) return false;
        return true;
      });
      const page = params?.page ?? 1;
      const limit = params?.limit ?? 25;
      const start = (page - 1) * limit;
      const items = filtered.slice(start, start + limit);
      const totalPages = Math.max(1, Math.ceil(filtered.length / limit));
      return {
        items,
        pagination: {
          page,
          limit,
          total: filtered.length,
          totalPages,
          hasNextPage: page < totalPages,
          hasPreviousPage: page > 1,
        },
      };
    },
  },
};
