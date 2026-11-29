import type { RuleDefinition } from '../lib/rules';

export interface ClaimPackInput {
  caseId: string;
  assetId: string;
  generatedDate: string;
  deceased: {
    name: string;
    dateOfDeath: string;
    deathCertNo: string;
  };
  claimant: {
    name: string;
    relation: string;
    address: string;
    payoutBankLast4: string;
    payoutIfsc: string;
  };
  asset: {
    kind: string;
    institution: string;
    branch: string;
    idLast4: string;
    route: string;
    survivorPath?: boolean;
    estimatedValue?: number;
    documents: string[];
  };
  rules: RuleDefinition[];
}

export interface FormFieldRow {
  label: string;
  value: string;
}

export interface FormDefinition {
  title: string;
  subtitle: string;
  fields: FormFieldRow[];
  declaration: string;
}

const BLANK = '________________________';

function valOrBlank(v: string | undefined): string {
  const trimmed = (v ?? '').trim();
  return trimmed.length > 0 ? trimmed : BLANK;
}

function formatKindLabel(kind: string): string {
  return kind.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatRouteLabel(route: string, survivorPath?: boolean): string {
  if (route === 'nominee' && survivorPath) return 'Joint Account Survivorship';
  if (route === 'nominee') return 'Registered Nominee Claim';
  if (route === 'simplified_no_nominee') return 'Simplified Procedure (No Nominee)';
  if (route === 'checklist_only') return 'Authority Checklist / Transfer';
  return formatKindLabel(route);
}

/**
 * Build the form definition for Page 2 of the claim pack based on the matched rule's `form` ID.
 */
export function buildClaimFormDefinition(input: ClaimPackInput): FormDefinition {
  const primaryFormId = input.rules[0]?.form ?? 'standard-claim-form';
  const last4Display = input.asset.idLast4 ? `XXXX${input.asset.idLast4}` : BLANK;
  const payoutAcctDisplay = input.claimant.payoutBankLast4
    ? `XXXX${input.claimant.payoutBankLast4}`
    : BLANK;

  const commonFields: FormFieldRow[] = [
    { label: 'Institution / Office', value: valOrBlank(input.asset.institution) },
    { label: 'Branch', value: valOrBlank(input.asset.branch) },
    { label: 'Asset Type', value: formatKindLabel(input.asset.kind) },
    { label: 'Account / Policy / ID (Last 4)', value: last4Display },
    {
      label: 'Claim Route',
      value: formatRouteLabel(input.asset.route, input.asset.survivorPath),
    },
    { label: 'Deceased Holder Name', value: valOrBlank(input.deceased.name) },
    { label: 'Date of Death', value: valOrBlank(input.deceased.dateOfDeath) },
    {
      label: 'Death Certificate Reg. No.',
      value: valOrBlank(input.deceased.deathCertNo),
    },
    { label: 'Claimant Full Name', value: valOrBlank(input.claimant.name) },
    {
      label: 'Relationship to Deceased',
      value: valOrBlank(input.claimant.relation),
    },
    { label: 'Claimant Address', value: valOrBlank(input.claimant.address) },
    { label: 'Payout Account (Last 4)', value: payoutAcctDisplay },
    { label: 'Payout Bank IFSC', value: valOrBlank(input.claimant.payoutIfsc) },
  ];

  if (primaryFormId === 'rbi-standard-claim-form-simplified') {
    return {
      title: 'CLAIM FORM — SIMPLIFIED PROCEDURE (NO NOMINATION)',
      subtitle:
        'Prepared per RBI Directions on Settlement of Claims in respect of Deceased Customers of Banks, 2025',
      fields: [
        ...commonFields,
        {
          label: 'Estimated Claim Amount',
          value:
            input.asset.estimatedValue !== undefined
              ? `Rs. ${input.asset.estimatedValue.toLocaleString('en-IN')}`
              : BLANK,
        },
        {
          label: 'Will / Dispute Declared',
          value: 'No Will / No Dispute (confirm before signing)',
        },
        {
          label: 'Indemnity / Disclaimer Note',
          value: 'Attach signed Indemnity Bond & Heir Disclaimer if applicable',
        },
      ],
      declaration:
        'I declare that the information provided above is true to the best of my knowledge and that there is no will or dispute among legal heirs regarding this account.',
    };
  }

  if (primaryFormId === 'epfo-composite-claim-death') {
    return {
      title: 'EPFO COMPOSITE DEATH CLAIM DETAILS (FORM 20 / 10-D / 5-IF)',
      subtitle:
        'Reference sheet for PF Settlement (Form 20), Pension (Form 10-D), and EDLI (Form 5-IF)',
      fields: [
        ...commonFields,
        {
          label: 'Benefits Claimed',
          value: 'PF Balance (Form 20) / EPS Pension (Form 10-D) / EDLI (Form 5-IF)',
        },
        {
          label: 'Submission Channel',
          value: 'Through last employer or jurisdictional EPFO office',
        },
      ],
      declaration:
        'I declare that I am the registered nominee / eligible family member of the deceased EPF member and request settlement of applicable PF, Pension, and EDLI benefits.',
    };
  }

  if (primaryFormId === 'insurer-death-claim-cover') {
    return {
      title: 'LIFE INSURANCE DEATH CLAIM DETAILS',
      subtitle: 'Reference sheet to accompany the insurer death claim form',
      fields: [
        ...commonFields,
        {
          label: 'Original Policy Bond Attached',
          value: '[ ] Yes   [ ] No (lost policy indemnity required)',
        },
      ],
      declaration:
        'I request settlement of the death claim under the above-mentioned policy and submit the enclosed supporting documents.',
    };
  }

  return {
    title:
      primaryFormId === 'rbi-standard-claim-form-survivor'
        ? 'SURVIVOR CLAIM FORM — JOINT ACCOUNT MANDATE'
        : 'STANDARD DECEASED CLAIM FORM — NOMINEE',
    subtitle:
      'Prepared per RBI Directions on Settlement of Claims in respect of Deceased Customers of Banks, 2025',
    fields: commonFields,
    declaration:
      'I declare that the above particulars are true and request release / settlement of the account in accordance with official rules.',
  };
}
