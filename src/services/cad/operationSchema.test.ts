import { describe, expect, it } from 'vitest';
import fixtures from '../../../schema/operation-cases.json';
import { validateOperation, validateProposal } from './operationSchema';

describe('operation schema', () => {
  for (const c of fixtures.cases as any[]) {
    it(c.name, () => {
      const op: any = { ...structuredClone(fixtures.base), ...c.patch };
      if (c.delete) delete op[c.delete];
      const errs = c.proposal ? validateProposal(op) : validateOperation(op);
      if (c.refusedAt === null) expect(errs).toEqual([]);
      else expect(errs.map((e) => e.path)).toContain(c.refusedAt);
    });
  }

  it('refuses a modify_dimension value at or below 0 from the agent, whose tool offers lengths only, and not from other callers (L13 T2)', () => {
    const op = { ...structuredClone(fixtures.base), type: 'modify_dimension', params: { parameter: 'b3.offset', value: { value: 0, unit: 'mm' } } };
    expect(validateProposal(op, true).map((e) => e.path)).toContain('/params/value/value');
    expect(validateProposal(op)).toEqual([]);
  });

  it('takes the assembly kinds from an assembly request\'s agent only, and an export component from no agent (L15 T3)', () => {
    const asm = { ...structuredClone(fixtures.base), type: 'check_interference', params: {} };
    expect(validateProposal(asm, 'assembly')).toEqual([]);
    const one = { ...structuredClone(fixtures.base), type: 'export', params: { format: 'step', component: 'shaft' } };
    for (const agent of [true, 'assembly'] as const) expect(validateProposal(one, agent).map((e) => e.path)).toContain('/params/component');
    expect(validateProposal(one)).toEqual([]);
  });

  it('refuses the assembly kinds from the agent, whose tools do not offer them yet, and not from other callers (L15 T2)', () => {
    const op = { ...structuredClone(fixtures.base), type: 'check_interference', params: {} };
    expect(validateProposal(op, true).map((e) => e.path)).toContain('/type');
    expect(validateProposal(op)).toEqual([]);
  });

  it('refuses a delete_feature from the agent, whose tools do not offer it, and not from other callers (L13 T5 C2)', () => {
    const op = { ...structuredClone(fixtures.base), type: 'delete_feature', params: { feature: 'b3' } };
    expect(validateProposal(op, true).map((e) => e.path)).toContain('/type');
    expect(validateProposal(op)).toEqual([]);
  });
});
