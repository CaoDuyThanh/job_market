import { describe, expect, it } from 'vitest';
import { addCondition, addFilterGroup, emptyFilterGroup, removeFilterAt } from '../src/ui/filters';

describe('visual filter model helpers', () => {
  it('adds and removes nested AND/OR filter groups without sharing mutable children', () => {
    const root = emptyFilterGroup();
    const nested = addFilterGroup(root, [], 'or');
    const populated = addCondition(nested, [0], { kind: 'condition', field: 'skills', op: 'contains', value: 'SQL' });
    expect(populated.children[0]).toMatchObject({ kind: 'group', logic: 'or' });
    expect(removeFilterAt(populated, [0, 0]).children[0]).toEqual(emptyFilterGroup('or'));
    expect(root.children).toEqual([]);
  });
});
