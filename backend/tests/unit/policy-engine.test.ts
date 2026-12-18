import { InvoiceStatus, PolicyDecision } from '@prisma/client';
import { Keypair } from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import { assertValidInvoiceTransition } from '../../src/modules/invoices/invoice-state-machine.js';
import {
  evaluateInvoicePolicyPure,
  type EvaluateInvoicePolicyInput,
} from '../../src/modules/policies/policy-evaluator.js';
import { ConflictError } from '../../src/utils/errors.js';
import { parseAmountToBaseUnits } from '../../src/utils/money.js';

const wsId = '11111111-1111-4111-8111-111111111111';
const otherWsId = '22222222-2222-4222-8222-222222222222';
const vendorWallet = Keypair.random().publicKey();
const otherWallet = Keypair.random().publicKey();

function buildBaseInput(
  overrides: Partial<EvaluateInvoicePolicyInput> = {},
): EvaluateInvoicePolicyInput {
  return {
    invoice: {
      id: 'inv-1',
      workspaceId: wsId,
      status: InvoiceStatus.EXTRACTED,
      vendorId: 'ven-1',
      vendorName: 'Stellar Cloud',
      invoiceNumber: 'INV-001',
      amountBaseUnits: parseAmountToBaseUnits('500'),
      currency: 'USD',
      assetCode: 'USDC',
      destinationWallet: vendorWallet,
    },
    vendor: {
      id: 'ven-1',
      workspaceId: wsId,
      name: 'Stellar Cloud',
      walletAddress: vendorWallet,
      isApproved: true,
    },
    hasDuplicate: false,
    latestExtraction: {
      extractionStatus: 'SUCCEEDED',
      warnings: [],
    },
    policy: {
      id: 'pol-1',
      workspaceId: wsId,
      version: 1,
      maxSinglePaymentLimitBaseUnits: parseAmountToBaseUnits('5000'),
      requireApprovalAboveBaseUnits: parseAmountToBaseUnits('1000'),
      autoApproveLimitBaseUnits: parseAmountToBaseUnits('1000'),
      allowSelfApproval: false,
      requireApprovedVendor: true,
      requireCompleteExtraction: true,
      minApprovers: 1,
      allowedCurrencies: ['USD', 'USDC'],
      allowedAssetCodes: ['USDC'],
    },
    hasSatisfiedApproval: false,
    ...overrides,
  };
}

describe('Deterministic Policy Engine (unit & boundary cases)', () => {
  it('returns ALLOWED for approved vendor invoice within autoApproveLimit', () => {
    const res = evaluateInvoicePolicyPure(buildBaseInput());
    expect(res.decision).toBe(PolicyDecision.ALLOWED);
    expect(res.reasonCodes).toEqual(['ALL_POLICY_CHECKS_PASSED']);
  });

  it('returns NEEDS_APPROVAL when invoice exceeds requireApprovalAbove or autoApproveLimit is 0', () => {
    const base = buildBaseInput();
    const aboveRes = evaluateInvoicePolicyPure({
      ...base,
      invoice: {
        ...base.invoice,
        amountBaseUnits: parseAmountToBaseUnits('1000.0000001'), // +1 asset base unit boundary
      },
    });
    expect(aboveRes.decision).toBe(PolicyDecision.NEEDS_APPROVAL);
    expect(aboveRes.reasonCodes).toContain('HUMAN_APPROVAL_REQUIRED');

    const zeroAutoRes = evaluateInvoicePolicyPure({
      ...base,
      policy: {
        ...base.policy,
        autoApproveLimitBaseUnits: 0n,
        requireApprovalAboveBaseUnits: 0n,
      },
    });
    expect(zeroAutoRes.decision).toBe(PolicyDecision.NEEDS_APPROVAL);
  });

  it('blocks unapproved vendor, cross-workspace vendor, and destination wallet mismatch', () => {
    const base = buildBaseInput();
    const baseVendor = base.vendor ?? {
      id: 'ven-1',
      workspaceId: wsId,
      name: 'Stellar Cloud',
      walletAddress: vendorWallet,
      isApproved: true,
    };

    const unapproved = evaluateInvoicePolicyPure({
      ...base,
      vendor: { ...baseVendor, isApproved: false },
    });
    expect(unapproved.decision).toBe(PolicyDecision.BLOCKED);
    expect(unapproved.reasonCodes).toContain('VENDOR_NOT_APPROVED');

    const crossWs = evaluateInvoicePolicyPure({
      ...base,
      vendor: { ...baseVendor, workspaceId: otherWsId },
    });
    expect(crossWs.decision).toBe(PolicyDecision.BLOCKED);
    expect(crossWs.reasonCodes).toContain('VENDOR_WORKSPACE_MISMATCH');

    const walletMismatch = evaluateInvoicePolicyPure({
      ...base,
      invoice: { ...base.invoice, destinationWallet: otherWallet },
    });
    expect(walletMismatch.decision).toBe(PolicyDecision.BLOCKED);
    expect(walletMismatch.reasonCodes).toContain('DESTINATION_WALLET_MISMATCH');
  });

  it('enforces spending limit boundary in exact base units and blocks unconfigured limits', () => {
    const base = buildBaseInput();

    // Exactly equal to maxSinglePaymentLimit passes spending limit
    const exactMax = evaluateInvoicePolicyPure({
      ...base,
      invoice: { ...base.invoice, amountBaseUnits: parseAmountToBaseUnits('5000') },
    });
    expect(exactMax.decision).toBe(PolicyDecision.NEEDS_APPROVAL);

    // 1 base unit over maxSinglePaymentLimit is BLOCKED
    const overMax = evaluateInvoicePolicyPure({
      ...base,
      invoice: { ...base.invoice, amountBaseUnits: parseAmountToBaseUnits('5000.0000001') },
    });
    expect(overMax.decision).toBe(PolicyDecision.BLOCKED);
    expect(overMax.reasonCodes).toContain('EXCEEDS_MAX_SINGLE_PAYMENT_LIMIT');

    // Unconfigured maxSinglePaymentLimit (0) blocks
    const unconfigured = evaluateInvoicePolicyPure({
      ...base,
      policy: { ...base.policy, maxSinglePaymentLimitBaseUnits: 0n },
    });
    expect(unconfigured.decision).toBe(PolicyDecision.BLOCKED);
    expect(unconfigured.reasonCodes).toContain('SPENDING_LIMIT_NOT_CONFIGURED');
  });

  it('blocks duplicate invoices, missing fields, invalid amounts, low-confidence and suspicious extractions', () => {
    const base = buildBaseInput();

    expect(evaluateInvoicePolicyPure({ ...base, hasDuplicate: true }).reasonCodes).toContain(
      'DUPLICATE_INVOICE',
    );

    const missingFields = evaluateInvoicePolicyPure({
      ...base,
      invoice: { ...base.invoice, invoiceNumber: null, amountBaseUnits: 0n },
    });
    expect(missingFields.decision).toBe(PolicyDecision.BLOCKED);
    expect(missingFields.requiresCorrection).toBe(true);
    expect(missingFields.reasonCodes).toContain('MISSING_OR_INVALID_INVOICE_FIELDS');

    const lowConfidence = evaluateInvoicePolicyPure({
      ...base,
      invoice: { ...base.invoice, status: InvoiceStatus.NEEDS_CORRECTION },
    });
    expect(lowConfidence.decision).toBe(PolicyDecision.BLOCKED);
    expect(lowConfidence.reasonCodes).toContain('EXTRACTION_REQUIRES_CORRECTION');

    const promptInjection = evaluateInvoicePolicyPure({
      ...base,
      latestExtraction: {
        extractionStatus: 'NEEDS_CORRECTION',
        warnings: ['PROMPT_INJECTION_DETECTED'],
      },
    });
    expect(promptInjection.decision).toBe(PolicyDecision.BLOCKED);
    expect(promptInjection.reasonCodes).toContain('SUSPICIOUS_EXTRACTION_WARNING');
  });

  it('changes decision deterministically when policy changes', () => {
    const base = buildBaseInput();
    expect(evaluateInvoicePolicyPure(base).decision).toBe(PolicyDecision.ALLOWED);

    const tightened = evaluateInvoicePolicyPure({
      ...base,
      policy: {
        ...base.policy,
        version: 2,
        maxSinglePaymentLimitBaseUnits: parseAmountToBaseUnits('100'),
      },
    });
    expect(tightened.decision).toBe(PolicyDecision.BLOCKED);
    expect(tightened.policySnapshot.policyVersion).toBe(2);
  });
});

describe('Invoice State Machine transitions', () => {
  it('blocks invalid direct transitions to APPROVED and terminal transitions from REJECTED', () => {
    expect(() => {
      assertValidInvoiceTransition(InvoiceStatus.DRAFT, InvoiceStatus.APPROVED);
    }).toThrow(ConflictError);

    expect(() => {
      assertValidInvoiceTransition(InvoiceStatus.EXTRACTED, InvoiceStatus.APPROVED);
    }).toThrow(ConflictError);

    expect(() => {
      assertValidInvoiceTransition(InvoiceStatus.REJECTED, InvoiceStatus.APPROVED);
    }).toThrow(ConflictError);

    expect(() => {
      assertValidInvoiceTransition(InvoiceStatus.PENDING_APPROVAL, InvoiceStatus.APPROVED);
    }).not.toThrow();
  });
});
