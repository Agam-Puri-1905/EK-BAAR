import * as fs from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';
import { determineRoute, loadAllRules, loadRulesFromDirectory, ruleSchema } from '../src/lib/rules';

const RULES_DIR = path.resolve(__dirname, '../src/rules');

describe('curated rule files validation', () => {
  it('loads bank.json, epf.json, insurance.json, household.json, and escalation.json', () => {
    const files = fs
      .readdirSync(RULES_DIR)
      .filter((f) => f.endsWith('.json'))
      .sort();
    expect(files).toEqual([
      'bank.json',
      'epf.json',
      'escalation.json',
      'household.json',
      'insurance.json',
    ]);
  });

  it('FAILS if any rule in src/rules/*.json is missing source_url, clause, or quote', () => {
    const loadedFiles = loadRulesFromDirectory(RULES_DIR);
    expect(loadedFiles.length).toBeGreaterThanOrEqual(4);

    const seenIds = new Set<string>();

    for (const { file, rules } of loadedFiles) {
      expect(rules.length, `${file} must contain at least one rule`).toBeGreaterThan(0);

      for (const rule of rules) {
        const parsed = ruleSchema.safeParse(rule);
        expect(parsed.success, `${file} rule ${rule.id} failed schema`).toBe(true);
        expect(
          rule.source_url.trim().length,
          `${file} rule ${rule.id} missing source_url`,
        ).toBeGreaterThan(0);
        expect(rule.clause.trim().length, `${file} rule ${rule.id} missing clause`).toBeGreaterThan(
          0,
        );
        expect(rule.quote.trim().length, `${file} rule ${rule.id} missing quote`).toBeGreaterThan(
          0,
        );
        expect(seenIds.has(rule.id), `Duplicate rule id: ${rule.id}`).toBe(false);
        seenIds.add(rule.id);
      }
    }

    expect(loadAllRules().length).toBe(seenIds.size);
  });
});

describe('determineRoute — bank deposit decision order', () => {
  it('1. routes joint account with survivorship mandate to nominee (survivor path)', () => {
    const decision = determineRoute({
      kind: 'bank_deposit',
      institution: 'Sahyadri Specimen Bank',
      nomineeStatus: 'not_registered',
      jointAccount: true,
      survivorshipMandate: true,
    });

    expect(decision.route).toBe('nominee');
    expect(decision.survivorPath).toBe(true);
    expect(decision.status).toBe('pack_ready');
    expect(decision.ruleIds).toEqual(['bank.survivor.mandate']);
    expect(decision.rules[0].source_url).toContain('rbi.org.in');
  });

  it('routes a locker without a nominee to the locker simplified checklist', () => {
    const decision = determineRoute({
      kind: 'locker',
      institution: 'Sahyadri Specimen Bank',
      nomineeStatus: 'not_registered',
    });

    expect(decision.route).toBe('simplified_no_nominee');
    expect(decision.ruleIds).toEqual(['locker.simplified.documents']);
  });

  it('2. routes registered nominee account to standard nominee path', () => {
    const decision = determineRoute({
      kind: 'bank_deposit',
      institution: 'Sahyadri Specimen Bank',
      nomineeStatus: 'registered',
      jointAccount: false,
    });

    expect(decision.route).toBe('nominee');
    expect(decision.survivorPath).toBe(false);
    expect(decision.status).toBe('pack_ready');
    expect(decision.ruleIds).toEqual(['bank.nominee.standard']);
    expect(decision.documents.length).toBeGreaterThan(0);
  });

  it('3. routes no-nominee claim at or below ₹15L commercial threshold to simplified_no_nominee', () => {
    const decision = determineRoute({
      kind: 'bank_deposit',
      institution: 'Sahyadri Specimen Bank',
      nomineeStatus: 'not_registered',
      estimatedValue: 1500000,
      willExists: false,
      disputeExists: false,
    });

    expect(decision.route).toBe('simplified_no_nominee');
    expect(decision.status).toBe('pack_ready');
    expect(decision.ruleIds).toEqual(['bank.simplified.documents']);
  });

  it('3b. routes no-nominee cooperative bank claim ≤ ₹5L to simplified_no_nominee and > ₹5L to needs_legal_help', () => {
    const underCoop = determineRoute({
      kind: 'bank_deposit',
      institution: 'Janata Sahakari Cooperative Bank',
      nomineeStatus: 'not_registered',
      estimatedValue: 500000,
      willExists: false,
      disputeExists: false,
    });
    expect(underCoop.route).toBe('simplified_no_nominee');
    expect(underCoop.ruleIds).toEqual(['bank.simplified.cooperative']);

    const overCoop = determineRoute({
      kind: 'bank_deposit',
      institution: 'Janata Sahakari Cooperative Bank',
      nomineeStatus: 'not_registered',
      estimatedValue: 600000,
      willExists: false,
      disputeExists: false,
    });
    expect(overCoop.route).toBe('needs_legal_help');
    expect(overCoop.status).toBe('found');
  });

  it('4. routes will exists, dispute, or claim above ₹15L threshold to needs_legal_help', () => {
    const withWill = determineRoute({
      kind: 'bank_deposit',
      nomineeStatus: 'registered',
      willExists: true,
    });
    expect(withWill.route).toBe('needs_legal_help');
    expect(withWill.status).toBe('found');

    const withDispute = determineRoute({
      kind: 'bank_deposit',
      nomineeStatus: 'not_registered',
      estimatedValue: 100000,
      disputeExists: true,
    });
    expect(withDispute.route).toBe('needs_legal_help');
    expect(withDispute.status).toBe('found');

    const aboveThreshold = determineRoute({
      kind: 'bank_deposit',
      nomineeStatus: 'not_registered',
      estimatedValue: 1600000,
      willExists: false,
      disputeExists: false,
    });
    expect(aboveThreshold.route).toBe('needs_legal_help');
    expect(aboveThreshold.ruleIds).toEqual(['bank.legal_help.required']);
  });

  it('5. returns details_needed and nominee question when nomineeStatus is unknown', () => {
    const decision = determineRoute({
      kind: 'bank_deposit',
      institution: 'Sahyadri Specimen Bank',
      nomineeStatus: 'unknown',
    });

    expect(decision.route).toBeUndefined();
    expect(decision.status).toBe('details_needed');
    expect(decision.question).toBeDefined();
    expect(decision.question?.field).toBe('nomineeStatus');
    expect(decision.question?.prompt).toContain('nominee');
    expect(decision.question?.options.map((o) => o.value)).toEqual([
      'registered',
      'not_registered',
      'unknown',
    ]);
  });
});

describe('determineRoute — EPF, insurance, and household assets', () => {
  it('routes EPF to composite claim form checklist', () => {
    const decision = determineRoute({
      kind: 'epf',
      nomineeStatus: 'registered',
    });
    expect(decision.route).toBe('nominee');
    expect(decision.ruleIds).toEqual(['epf.death.composite']);
    expect(new URL(decision.rules[0].source_url).hostname.endsWith('.gov.in')).toBe(true);
  });

  it('routes life insurance and household kinds to their sourced rules', () => {
    const lic = determineRoute({
      kind: 'life_insurance',
      nomineeStatus: 'registered',
    });
    expect(lic.route).toBe('nominee');
    expect(lic.ruleIds).toEqual(['insurance.life.death']);

    const lpg = determineRoute({
      kind: 'lpg',
      nomineeStatus: 'unknown',
    });
    expect(lpg.route).toBe('checklist_only');
    expect(lpg.ruleIds).toEqual(['household.lpg.transfer']);

    const vehicle = determineRoute({
      kind: 'vehicle',
      nomineeStatus: 'unknown',
    });
    expect(vehicle.route).toBe('checklist_only');
    expect(vehicle.ruleIds).toEqual(['household.vehicle.transfer']);
  });
});
