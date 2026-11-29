import { deepMask } from '../lib/mask';

export interface ComplaintInput {
  caseId: string;
  assetId: string;
  deceased: {
    name: string;
    dateOfDeath: string;
  };
  claimant: {
    name: string;
    relation: string;
    address: string;
  };
  asset: {
    institution: string;
    branch: string;
    idLast4: string;
    submittedAt: string;
    daysElapsed: number;
    bankComplaintDate?: string;
  };
  type: 'bank_complaint' | 'ombudsman_complaint';
  portalUrl?: string;
}

/**
 * Generate a bank grievance complaint or RBI Ombudsman complaint draft.
 * All input strings are masked via deepMask so no 6+ consecutive digits ever appear.
 */
export function generateComplaintLetter(rawInput: ComplaintInput): string {
  const input = deepMask(rawInput);
  const acctMasked = input.asset.idLast4 ? `XXXX${input.asset.idLast4}` : 'XXXX';
  const submittedDate = input.asset.submittedAt.slice(0, 10);
  const holderName = input.deceased.name || 'Account Holder';
  const dateOfDeath = input.deceased.dateOfDeath || 'Not specified';
  const claimantName = input.claimant.name || 'Claimant';
  const claimantAddress = input.claimant.address || 'Address on record';
  const branchText = input.asset.branch ? `, ${input.asset.branch}` : '';
  const portalUrl = input.portalUrl ?? 'https://cms.rbi.org.in';

  if (input.type === 'bank_complaint') {
    return [
      `To,`,
      `The Principal Nodal Officer / Grievance Redressal Officer,`,
      `${input.asset.institution}${branchText}`,
      ``,
      `Subject: Delay in Settlement of Deceased Customer Claim — Account ending in ${acctMasked}`,
      ``,
      `Dear Sir / Madam,`,
      ``,
      `I am writing regarding the pending deceased claim for Late ${holderName} (Date of Death: ${dateOfDeath}) in respect of account/policy ending in ${acctMasked}.`,
      ``,
      `The complete claim documents were submitted on ${submittedDate}. It has now been ${input.asset.daysElapsed} days since submission, and the claim has not yet been settled.`,
      ``,
      `As per RBI's Directions on Deceased Account Claims, 2025 (RBI/2025-26/82), the bank is required to settle the claim within 15 calendar days of receipt of all required documents. Compensation at the Bank Rate + 4% per annum applies for the period of delay caused by the bank.`,
      ``,
      `Kindly settle the claim without further delay and provide a written status update along with applicable delay compensation details.`,
      ``,
      `Yours faithfully,`,
      `${claimantName} (${input.claimant.relation || 'Claimant'})`,
      `${claimantAddress}`,
    ].join('\n');
  }

  const originalComplaintDate = input.asset.bankComplaintDate
    ? input.asset.bankComplaintDate.slice(0, 10)
    : 'earlier written notice';

  return [
    `To,`,
    `The RBI Ombudsman,`,
    `Centralised Receipt and Processing Centre (CRPC), Reserve Bank of India`,
    `Online Filing Portal: ${portalUrl}`,
    ``,
    `Subject: Escalation of Unresolved Deceased Claim — ${input.asset.institution}${branchText} (Account ending in ${acctMasked})`,
    ``,
    `Respected Sir / Madam,`,
    ``,
    `I wish to lodge a complaint under the Reserve Bank - Integrated Ombudsman Scheme regarding an unresolved deceased customer claim with ${input.asset.institution}${branchText}.`,
    ``,
    `Details of the claim:`,
    `- Deceased Account Holder: Late ${holderName} (Date of Death: ${dateOfDeath})`,
    `- Account / Identifier (Last 4 digits): ${acctMasked}`,
    `- Date Claim Submitted to Bank: ${submittedDate} (${input.asset.daysElapsed} days elapsed)`,
    `- Date Written Complaint Sent to Bank: ${originalComplaintDate}`,
    ``,
    `As per RBI's Directions on Deceased Account Claims, 2025, the bank is required to settle the claim within 15 calendar days of receiving all required documents, with compensation at Bank Rate + 4% per annum for bank-caused delay.`,
    ``,
    `Despite raising a formal written complaint with the bank on ${originalComplaintDate}, the bank has not resolved the matter within the 30-day response timeline. I am submitting this complaint via ${portalUrl} along with copies of the claim acknowledgement and original bank complaint.`,
    ``,
    `Yours faithfully,`,
    `${claimantName} (${input.claimant.relation || 'Claimant'})`,
    `${claimantAddress}`,
  ].join('\n');
}
