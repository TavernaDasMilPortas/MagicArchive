import {getChecker, resolveCanonicalCheckerId} from '../checkers/registry.mjs';

export function normalizeVerificationReferences(skills = []) {
  return (Array.isArray(skills) ? skills : []).map(skill => ({
    ...skill,
    requiredVerifications: [...new Set((skill.requiredVerifications ?? []).map(resolveCanonicalCheckerId))]
  }));
}

// Decrees and policies are instructions, never executable checker IDs.
export function validateVerificationReferences(skills = []) {
  for (const skill of skills) {
    if (!Array.isArray(skill.requiredVerifications)) throw Error('Skill requiredVerifications must be an array: ' + skill.id);
    for (const id of skill.requiredVerifications) {
      if (typeof id !== 'string' || !id.trim()) throw Error('Invalid checker ID in skill ' + skill.id);
      try { getChecker(resolveCanonicalCheckerId(id)); }
      catch { throw Error('Unknown checker ID in skill ' + skill.id + ': ' + id + '; policies and decrees belong in policy references'); }
    }
  }
}
