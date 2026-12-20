import type { FilterGroup, FilterNode, FilterCondition } from '../query/types';

export function emptyFilterGroup(logic: 'and' | 'or' = 'and'): FilterGroup { return { kind: 'group', logic, children: [] }; }

function updateAt(root: FilterGroup, path: number[], update: (group: FilterGroup) => FilterGroup): FilterGroup {
  if (!path.length) return update(root);
  const [index, ...rest] = path;
  const children = [...root.children];
  const child = children[index];
  if (!child || child.kind !== 'group') throw new Error('Filter path does not point to a group.');
  children[index] = updateAt(child, rest, update);
  return { ...root, children };
}

export function addFilterGroup(root: FilterGroup, path: number[], logic: 'and' | 'or'): FilterGroup {
  return updateAt(root, path, (group) => ({ ...group, children: [...group.children, emptyFilterGroup(logic)] }));
}

export function addCondition(root: FilterGroup, path: number[], condition: FilterCondition): FilterGroup {
  return updateAt(root, path, (group) => ({ ...group, children: [...group.children, { ...condition }] }));
}

export function removeFilterAt(root: FilterGroup, path: number[]): FilterGroup {
  if (!path.length) return root;
  const last = path[path.length - 1];
  const parentPath = path.slice(0, -1);
  return updateAt(root, parentPath, (group) => ({ ...group, children: group.children.filter((_item, index) => index !== last) }));
}

export function updateFilterAt(root: FilterGroup, path: number[], value: FilterNode): FilterGroup {
  if (!path.length) return value.kind === 'group' ? value : root;
  const last = path[path.length - 1];
  const parentPath = path.slice(0, -1);
  return updateAt(root, parentPath, (group) => ({ ...group, children: group.children.map((item, index) => index === last ? value : item) }));
}
