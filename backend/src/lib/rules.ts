import * as fs from 'fs';
import * as path from 'path';
import { z } from 'zod';
import bankRulesJson from '../rules/bank.json';
import epfRulesJson from '../rules/epf.json';
import householdRulesJson from '../rules/household.json';
import insuranceRulesJson from '../rules/insurance.json';
import type { AssetKind, AssetStatus, ClaimRoute, NomineeStatus } from './types';

export const ASSET_KINDS = [
  'bank_deposit',
  'fixed_deposit',
  'locker',
  'epf',
  'life_insurance',
  'pension',
  'mutual_fund',
  'shares',
  'lpg',
  'electricity',
  'ration_card',
  'vehicle',
  'other',
] as const;

export const CLAIM_ROUTES = [
  'nominee',
  'simplified_no_nominee',
  'legal_heir_documents',
  'needs_legal_help',
  'checklist_only',
] as const;

export const ruleSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(ASSET_KINDS),
  route: z.enum(CLAIM_ROUTES),
  when: z.record(z.unknown()),
  documents: z.array(z.string().min(1)).min(1),
  form: z.string().optional(),
  source_url: z.string().url(),
  clause: z.string().min(1),
  quote: z.string().min(1),
});

export type RuleDefinition = z.infer<typeof ruleSchema>;

export interface AssetRuleInput {
  kind: AssetKind;
  institution?: string;
  nomineeStatus: NomineeStatus;
  estimatedValue?: number;
  willExists?: boolean;
  disputeExists?: boolean;
  jointAccount?: boolean;
  survivorshipMandate?: boolean;
  bankType?: 'commercial' | 'cooperative';
}

export interface RouteQuestion {
  field: 'nomineeStatus';
  promptKey: string;
  prompt: string;
  options: Array<{ label: string; value: string }>;
}

export interface RouteDecision {
  route?: ClaimRoute;
  status: Extract<AssetStatus, 'details_needed' | 'pack_ready' | 'found'>;
  survivorPath?: boolean;
  ruleIds: string[];
  rules: RuleDefinition[];
  documents: string[];
  question?: RouteQuestion;
}

const COMMERCIAL_THRESHOLD_INR = 1500000;
const COOPERATIVE_THRESHOLD_INR = 500000;

let cachedRules: RuleDefinition[] | null = null;

export function loadAllRules(): RuleDefinition[] {
  if (cachedRules) return cachedRules;

  const raw = [...bankRulesJson, ...epfRulesJson, ...insuranceRulesJson, ...householdRulesJson];

  cachedRules = raw.map((entry, idx) => {
    const parsed = ruleSchema.safeParse(entry);
    if (!parsed.success) {
      throw new Error(
        `Invalid rule at index ${idx}: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
      );
    }
    return parsed.data;
  });

  return cachedRules;
}

/**
 * Dynamically read and validate every JSON file in `src/rules/`.
 * Useful in tests to guarantee no rule file omits source_url, clause, or quote.
 */
export function loadRulesFromDirectory(
  rulesDir: string = path.resolve(__dirname, '../rules'),
): Array<{ file: string; rules: RuleDefinition[] }> {
  const files = fs
    .readdirSync(rulesDir)
    .filter((f) => f.endsWith('.json') && f !== 'escalation.json')
    .sort();

  return files.map((file) => {
    const rawText = fs.readFileSync(path.join(rulesDir, file), 'utf8');
    const parsedJson = JSON.parse(rawText) as unknown;
    const arr = z.array(ruleSchema).parse(parsedJson);
    return { file, rules: arr };
  });
}

export function getRulesByIds(ruleIds: string[]): RuleDefinition[] {
  const all = loadAllRules();
  const byId = new Map(all.map((r) => [r.id, r]));
  return ruleIds.map((id) => byId.get(id)).filter((r): r is RuleDefinition => Boolean(r));
}

function findRule(id: string): RuleDefinition {
  const found = loadAllRules().find((r) => r.id === id);
  if (!found) {
    throw new Error(`Required rule missing: ${id}`);
  }
  return found;
}

function isCooperativeBank(asset: AssetRuleInput): boolean {
  if (asset.bankType === 'cooperative') return true;
  if (asset.bankType === 'commercial') return false;
  return /\b(co-?op|cooperative|sahakari)\b/i.test(asset.institution ?? '');
}

const BANK_KINDS = new Set<AssetKind>(['bank_deposit', 'fixed_deposit', 'locker']);

function determineBankRoute(asset: AssetRuleInput): RouteDecision {
  // Explicit will or dispute always requires legal help (Acceptance Test #8)
  if (asset.willExists === true || asset.disputeExists === true) {
    const rule = findRule('bank.legal_help.required');
    return {
      route: 'needs_legal_help',
      status: 'found',
      ruleIds: [rule.id],
      rules: [rule],
      documents: rule.documents,
    };
  }

  // 1. Joint account with survivorship mandate ("either or survivor" etc.)
  if (asset.jointAccount === true && asset.survivorshipMandate === true) {
    const rule = findRule('bank.survivor.mandate');
    return {
      route: 'nominee',
      status: 'pack_ready',
      survivorPath: true,
      ruleIds: [rule.id],
      rules: [rule],
      documents: rule.documents,
    };
  }

  // 2. Nominee registered
  if (asset.nomineeStatus === 'registered') {
    const ruleId =
      asset.kind === 'fixed_deposit'
        ? 'fixed_deposit.nominee.standard'
        : asset.kind === 'locker'
          ? 'locker.nominee.standard'
          : 'bank.nominee.standard';
    const rule = findRule(ruleId);
    return {
      route: 'nominee',
      status: 'pack_ready',
      survivorPath: false,
      ruleIds: [rule.id],
      rules: [rule],
      documents: rule.documents,
    };
  }

  // 5. Nominee status unknown -> ask the family
  if (asset.nomineeStatus === 'unknown') {
    return {
      route: undefined,
      status: 'details_needed',
      ruleIds: [],
      rules: [],
      documents: [],
      question: {
        field: 'nomineeStatus',
        promptKey: 'asset.questions.nominee',
        prompt: 'Is there a nominee registered on this account?',
        options: [
          { label: 'Yes', value: 'registered' },
          { label: 'No', value: 'not_registered' },
          { label: "I don't know, ask the bank", value: 'unknown' },
        ],
      },
    };
  }

  // 3 & 4. No nominee: check threshold (₹15L commercial / ₹5L cooperative)
  const coop = isCooperativeBank(asset);
  const threshold = coop ? COOPERATIVE_THRESHOLD_INR : COMMERCIAL_THRESHOLD_INR;

  if (asset.estimatedValue !== undefined && asset.estimatedValue > threshold) {
    const rule = findRule('bank.legal_help.required');
    return {
      route: 'needs_legal_help',
      status: 'found',
      ruleIds: [rule.id],
      rules: [rule],
      documents: rule.documents,
    };
  }

  const simplifiedRuleId =
    asset.kind === 'fixed_deposit'
      ? 'fixed_deposit.simplified.documents'
      : asset.kind === 'locker'
        ? 'locker.simplified.documents'
        : coop
          ? 'bank.simplified.cooperative'
          : 'bank.simplified.documents';
  const rule = findRule(simplifiedRuleId);

  return {
    route: 'simplified_no_nominee',
    status: 'pack_ready',
    ruleIds: [rule.id],
    rules: [rule],
    documents: rule.documents,
  };
}

/**
 * Determine the claim route, matched rule IDs, and required document checklist
 * for an asset using the curated rule files in `src/rules/*.json`.
 */
export function determineRoute(asset: AssetRuleInput): RouteDecision {
  if (BANK_KINDS.has(asset.kind)) {
    return determineBankRoute(asset);
  }

  if (asset.willExists === true || asset.disputeExists === true) {
    const rule = findRule('bank.legal_help.required');
    return {
      route: 'needs_legal_help',
      status: 'found',
      ruleIds: [rule.id],
      rules: [rule],
      documents: rule.documents,
    };
  }

  const allRules = loadAllRules();
  const matched =
    allRules.find((r) => r.kind === asset.kind) ?? findRule('household.other.checklist');

  return {
    route: matched.route,
    status: 'pack_ready',
    ruleIds: [matched.id],
    rules: [matched],
    documents: matched.documents,
  };
}
