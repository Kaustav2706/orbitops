import { InvoiceStatus, PolicyDecision } from '@prisma/client';
import { formatBaseUnitsToDecimal } from '../../utils/money.js';
import { isValidStellarPublicKey } from '../../utils/stellar-address.js';

export type RuleOutcome = 'PASS' | 'FAIL' | 'APPROVAL_REQUIRED';

export interface PolicyRuleExplanation {
  code: string;
  rule: string;
  outcome: RuleOutcome;
  message: string;
}

export interface PolicySnapshot {
  policyId: string;
  policyVersion: number;
  maxSinglePaymentLimit: string;
  requireApprovalAbove: string;
  autoApproveLimit: string;
  allowSelfApproval: boolean;
  requireApprovedVendor: boolean;
  requireCompleteExtraction: boolean;
  minApprovers: number;
  allowedCurrencies: string[] | null;
  allowedAssetCodes: string[] | null;
}

export interface EvaluateInvoicePolicyInput {
  invoice: {
    id: string;
    workspaceId: string;
    status: InvoiceStatus;
    vendorId: string | null;
    vendorName: string | null;
    invoiceNumber: string | null;
    amountBaseUnits: bigint | null;
    currency: string;
    assetCode: string;
    destinationWallet: string | null;
  };
  vendor: {
    id: string;
    workspaceId: string;
    name: string;
    walletAddress: string;
    isApproved: boolean;
  } | null;
  hasDuplicate: boolean;
  latestExtraction: {
    extractionStatus: string;
    warnings: string[];
    manuallyCorrectedAfterExtraction?: boolean;
  } | null;
  policy: {
    id: string;
    workspaceId: string;
    version: number;
    maxSinglePaymentLimitBaseUnits: bigint;
    requireApprovalAboveBaseUnits: bigint;
    autoApproveLimitBaseUnits: bigint;
    allowSelfApproval: boolean;
    requireApprovedVendor: boolean;
    requireCompleteExtraction: boolean;
    minApprovers: number;
    allowedCurrencies: string[] | null;
    allowedAssetCodes: string[] | null;
  };
  hasSatisfiedApproval?: boolean;
  evaluatedAt?: Date;
}

export interface PolicyEvaluationResult {
  decision: PolicyDecision;
  requiresCorrection: boolean;
  reasonCodes: string[];
  explanations: PolicyRuleExplanation[];
  policySnapshot: PolicySnapshot;
  evaluatedAt: Date;
}

const INELIGIBLE_EVAL_STATUSES: ReadonlySet<InvoiceStatus> = new Set([
  InvoiceStatus.REJECTED,
  InvoiceStatus.PAYMENT_PREPARED,
  InvoiceStatus.SUBMITTED,
  InvoiceStatus.CONFIRMED,
  InvoiceStatus.RECONCILIATION_REQUIRED,
]);

export function evaluateInvoicePolicyPure(
  input: EvaluateInvoicePolicyInput,
): PolicyEvaluationResult {
  const evaluatedAt = input.evaluatedAt ?? new Date();
  const explanations: PolicyRuleExplanation[] = [];
  const correctionCodes = new Set<string>();
  let needsApproval = false;

  const { invoice, vendor, policy, latestExtraction } = input;

  const policySnapshot: PolicySnapshot = {
    policyId: policy.id,
    policyVersion: policy.version,
    maxSinglePaymentLimit: formatBaseUnitsToDecimal(policy.maxSinglePaymentLimitBaseUnits, true),
    requireApprovalAbove: formatBaseUnitsToDecimal(policy.requireApprovalAboveBaseUnits, true),
    autoApproveLimit: formatBaseUnitsToDecimal(policy.autoApproveLimitBaseUnits, true),
    allowSelfApproval: policy.allowSelfApproval,
    requireApprovedVendor: policy.requireApprovedVendor,
    requireCompleteExtraction: policy.requireCompleteExtraction,
    minApprovers: policy.minApprovers,
    allowedCurrencies: policy.allowedCurrencies,
    allowedAssetCodes: policy.allowedAssetCodes,
  };

  const addFail = (code: string, rule: string, message: string, correction = false): void => {
    if (correction) {
      correctionCodes.add(code);
    }
    explanations.push({ code, rule, outcome: 'FAIL', message });
  };

  const addPass = (code: string, rule: string, message: string): void => {
    explanations.push({ code, rule, outcome: 'PASS', message });
  };

  // 1. Workspace isolation & invoice lifecycle eligibility
  if (invoice.workspaceId !== policy.workspaceId) {
    addFail(
      'WORKSPACE_MISMATCH',
      'workspace_isolation',
      'Invoice does not belong to the evaluated workspace policy',
    );
  } else if (INELIGIBLE_EVAL_STATUSES.has(invoice.status)) {
    addFail(
      'INVOICE_STATUS_INELIGIBLE',
      'invoice_lifecycle',
      `Invoice in status '${invoice.status}' is not eligible for policy evaluation`,
    );
  } else {
    addPass('INVOICE_LIFECYCLE_ELIGIBLE', 'invoice_lifecycle', 'Invoice status is eligible');
  }

  // 2. Invoice integrity & required financial fields
  const hasRequiredFields =
    Boolean(invoice.invoiceNumber?.trim()) &&
    Boolean(invoice.vendorName?.trim()) &&
    invoice.amountBaseUnits !== null &&
    invoice.amountBaseUnits > 0n;

  if (!hasRequiredFields) {
    addFail(
      'MISSING_OR_INVALID_INVOICE_FIELDS',
      'invoice_integrity',
      'Invoice must include vendor name, invoice number, and a positive monetary amount',
      true,
    );
  } else {
    addPass('INVOICE_FIELDS_COMPLETE', 'invoice_integrity', 'Required invoice fields are present');
  }

  if (policy.allowedCurrencies && policy.allowedCurrencies.length > 0) {
    const normalizedCur = invoice.currency.trim().toUpperCase();
    if (!policy.allowedCurrencies.includes(normalizedCur)) {
      addFail(
        'CURRENCY_NOT_ALLOWED',
        'currency_allowlist',
        `Currency '${normalizedCur}' is not permitted by workspace policy`,
      );
    }
  }

  if (policy.allowedAssetCodes && policy.allowedAssetCodes.length > 0) {
    const normalizedAsset = invoice.assetCode.trim().toUpperCase();
    if (!policy.allowedAssetCodes.includes(normalizedAsset)) {
      addFail(
        'ASSET_NOT_ALLOWED',
        'asset_allowlist',
        `Asset '${normalizedAsset}' is not permitted by workspace policy`,
      );
    }
  }

  // 3. Duplicate prevention
  if (input.hasDuplicate) {
    addFail(
      'DUPLICATE_INVOICE',
      'duplicate_detection',
      'A duplicate invoice fingerprint already exists in this workspace',
    );
  } else {
    addPass('NO_DUPLICATE_INVOICE', 'duplicate_detection', 'No duplicate invoice detected');
  }

  // 4. AI Extraction quality & untrusted document warnings
  if (policy.requireCompleteExtraction) {
    if (invoice.status === InvoiceStatus.NEEDS_CORRECTION) {
      addFail(
        'EXTRACTION_REQUIRES_CORRECTION',
        'extraction_quality',
        'Invoice requires manual review/correction before approval',
        true,
      );
    } else if (latestExtraction && !latestExtraction.manuallyCorrectedAfterExtraction) {
      const hasSuspiciousWarning = latestExtraction.warnings.includes('PROMPT_INJECTION_DETECTED');
      if (latestExtraction.extractionStatus === 'FAILED') {
        addFail(
          'EXTRACTION_FAILED',
          'extraction_quality',
          'Latest extraction failed; manual entry/correction is required',
          true,
        );
      } else if (hasSuspiciousWarning && latestExtraction.extractionStatus === 'NEEDS_CORRECTION') {
        addFail(
          'SUSPICIOUS_EXTRACTION_WARNING',
          'extraction_quality',
          'Untrusted document triggered prompt-injection or low-confidence warning',
          true,
        );
      } else {
        addPass('EXTRACTION_VALIDATED', 'extraction_quality', 'Extraction checks passed');
      }
    }
  }

  // 5. Vendor eligibility & wallet match
  if (policy.requireApprovedVendor) {
    if (!vendor) {
      addFail(
        'VENDOR_NOT_LINKED',
        'vendor_eligibility',
        'Invoice must be linked to an approved workspace vendor',
      );
    } else if (vendor.workspaceId !== invoice.workspaceId) {
      addFail(
        'VENDOR_WORKSPACE_MISMATCH',
        'vendor_eligibility',
        'Linked vendor does not belong to this workspace',
      );
    } else if (!vendor.isApproved) {
      addFail(
        'VENDOR_NOT_APPROVED',
        'vendor_eligibility',
        `Vendor '${vendor.name}' is not approved for payments`,
      );
    } else if (!isValidStellarPublicKey(vendor.walletAddress)) {
      addFail(
        'INVALID_VENDOR_WALLET',
        'vendor_eligibility',
        'Approved vendor does not have a valid Stellar wallet address',
      );
    } else if (!invoice.destinationWallet || invoice.destinationWallet !== vendor.walletAddress) {
      addFail(
        'DESTINATION_WALLET_MISMATCH',
        'vendor_eligibility',
        'Invoice destination wallet does not match the approved vendor wallet address',
      );
    } else {
      addPass(
        'VENDOR_APPROVED_AND_MATCHED',
        'vendor_eligibility',
        'Vendor is approved and destination wallet matches vendor record',
      );
    }
  } else if (vendor && vendor.workspaceId !== invoice.workspaceId) {
    addFail(
      'VENDOR_WORKSPACE_MISMATCH',
      'vendor_eligibility',
      'Linked vendor does not belong to this workspace',
    );
  } else if (invoice.destinationWallet && !isValidStellarPublicKey(invoice.destinationWallet)) {
    addFail(
      'INVALID_DESTINATION_WALLET',
      'vendor_eligibility',
      'Invoice destination wallet is not a valid Stellar public key',
    );
  }

  // 6. Deterministic spending limits & approval threshold (BigInt asset base units)
  if (policy.maxSinglePaymentLimitBaseUnits <= 0n) {
    addFail(
      'SPENDING_LIMIT_NOT_CONFIGURED',
      'spending_limit',
      'Workspace administrator must configure a positive maxSinglePaymentLimit before invoices can proceed',
    );
  } else if (invoice.amountBaseUnits !== null) {
    if (invoice.amountBaseUnits > policy.maxSinglePaymentLimitBaseUnits) {
      addFail(
        'EXCEEDS_MAX_SINGLE_PAYMENT_LIMIT',
        'spending_limit',
        `Invoice amount (${formatBaseUnitsToDecimal(invoice.amountBaseUnits, true)}) exceeds workspace maxSinglePaymentLimit (${policySnapshot.maxSinglePaymentLimit})`,
      );
    } else {
      addPass(
        'WITHIN_MAX_SINGLE_PAYMENT_LIMIT',
        'spending_limit',
        'Invoice amount is within workspace maximum payment limit',
      );

      const requiresHumanApproval =
        policy.autoApproveLimitBaseUnits === 0n ||
        invoice.amountBaseUnits > policy.requireApprovalAboveBaseUnits ||
        invoice.amountBaseUnits > policy.autoApproveLimitBaseUnits;

      if (requiresHumanApproval) {
        if (input.hasSatisfiedApproval) {
          addPass(
            'HUMAN_APPROVAL_SATISFIED',
            'approval_requirement',
            'Required human approval has been granted',
          );
        } else {
          needsApproval = true;
          explanations.push({
            code: 'HUMAN_APPROVAL_REQUIRED',
            rule: 'approval_requirement',
            outcome: 'APPROVAL_REQUIRED',
            message: `Human approval required (minApprovers=${policy.minApprovers.toString()}, requireApprovalAbove=${policySnapshot.requireApprovalAbove})`,
          });
        }
      } else {
        addPass(
          'WITHIN_AUTO_APPROVE_LIMIT',
          'approval_requirement',
          'Invoice is within workspace auto-approve limit',
        );
      }
    }
  }

  const hasHardFailure = explanations.some((e) => e.outcome === 'FAIL');

  let decision: PolicyDecision;
  if (hasHardFailure) {
    decision = PolicyDecision.BLOCKED;
  } else if (needsApproval) {
    decision = PolicyDecision.NEEDS_APPROVAL;
  } else {
    decision = PolicyDecision.ALLOWED;
  }

  const reasonCodes = explanations.filter((e) => e.outcome !== 'PASS').map((e) => e.code);
  if (reasonCodes.length === 0) {
    reasonCodes.push('ALL_POLICY_CHECKS_PASSED');
  }

  return {
    decision,
    requiresCorrection: hasHardFailure && correctionCodes.size > 0,
    reasonCodes,
    explanations,
    policySnapshot,
    evaluatedAt,
  };
}
