/**
 * Deterministic evaluators for scoring LLM outputs across reasoning effort levels.
 * Zero dependencies.
 */

export const SUPPORTED_EVALUATORS = Object.freeze([
  'exact',
  'contains',
  'regex',
  'json_valid',
  'json_keys',
]);

/**
 * Strip optional surrounding markdown code fences (e.g. ```json ... ```).
 * @param {string} text
 * @returns {string}
 */
export function stripCodeFences(text) {
  const trimmed = text.trim();
  const match = trimmed.match(/^```(?:[a-zA-Z0-9_-]+)?\s*\n([\s\S]*?)\n?```$/);
  return match ? match[1].trim() : trimmed;
}

/**
 * Evaluate a model output against a deterministic evaluator spec.
 *
 * @param {string} rawOutput
 * @param {object} spec
 * @param {'exact'|'contains'|'regex'|'json_valid'|'json_keys'} spec.type
 * @param {string|string[]} [spec.expected]
 * @param {string} [spec.pattern]
 * @param {string} [spec.flags]
 * @param {string[]} [spec.keys]
 * @param {boolean} [spec.caseSensitive=false]
 * @param {boolean} [spec.trim=true]
 * @returns {{ pass: boolean, score: number, reason: string }}
 */
export function evaluate(rawOutput, spec = {}) {
  const text = typeof rawOutput === 'string' ? rawOutput : String(rawOutput ?? '');
  const type = spec.type;
  const trim = spec.trim !== false;
  const caseSensitive = Boolean(spec.caseSensitive);
  const normalized = trim ? text.trim() : text;

  if (!type || !SUPPORTED_EVALUATORS.includes(type)) {
    throw new Error(
      `Unsupported evaluator type "${type}". Expected one of: ${SUPPORTED_EVALUATORS.join(', ')}`
    );
  }

  switch (type) {
    case 'exact': {
      const expected = typeof spec.expected === 'string' ? spec.expected : String(spec.expected ?? '');
      const a = caseSensitive ? normalized : normalized.toLowerCase();
      const b = caseSensitive ? (trim ? expected.trim() : expected) : (trim ? expected.trim() : expected).toLowerCase();
      const pass = a === b;
      return {
        pass,
        score: pass ? 1 : 0,
        reason: pass ? 'Exact match' : `Expected "${expected}", got "${normalized.slice(0, 80)}"`,
      };
    }

    case 'contains': {
      const targets = Array.isArray(spec.expected) ? spec.expected : [spec.expected ?? ''];
      if (targets.length === 0) {
        return { pass: true, score: 1, reason: 'No substrings specified' };
      }
      const haystack = caseSensitive ? normalized : normalized.toLowerCase();
      const matched = targets.filter((t) => {
        const needle = caseSensitive ? String(t) : String(t).toLowerCase();
        return haystack.includes(needle);
      });
      const score = matched.length / targets.length;
      const pass = matched.length === targets.length;
      return {
        pass,
        score,
        reason: pass
          ? `Matched all ${targets.length} substring(s)`
          : `Matched ${matched.length}/${targets.length} substring(s)`,
      };
    }

    case 'regex': {
      const pattern = spec.pattern ?? spec.expected;
      if (typeof pattern !== 'string' || pattern.length === 0) {
        throw new Error('Regex evaluator requires a non-empty "pattern" or "expected" string');
      }
      if (pattern.length > 500) {
        throw new Error('Regex pattern exceeds maximum allowed length (500 characters)');
      }
      if (/(\([^)]*[+*][^)]*\))[+*]/.test(pattern)) {
        throw new Error('Potentially unsafe nested-quantifier regex pattern rejected');
      }
      const flags = spec.flags ?? (caseSensitive ? '' : 'i');
      if (!/^[dgimsuvy]*$/.test(flags)) {
        throw new Error(`Invalid regex flags "${flags}"`);
      }
      const re = new RegExp(pattern, flags);
      const pass = re.test(normalized);
      return {
        pass,
        score: pass ? 1 : 0,
        reason: pass ? `Matched /${pattern}/${flags}` : `Did not match /${pattern}/${flags}`,
      };
    }

    case 'json_valid': {
      const candidate = stripCodeFences(normalized);
      try {
        JSON.parse(candidate);
        return { pass: true, score: 1, reason: 'Valid JSON' };
      } catch (err) {
        return { pass: false, score: 0, reason: `Invalid JSON: ${err.message}` };
      }
    }

    case 'json_keys': {
      const candidate = stripCodeFences(normalized);
      let parsed;
      try {
        parsed = JSON.parse(candidate);
      } catch (err) {
        return { pass: false, score: 0, reason: `Invalid JSON: ${err.message}` };
      }
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { pass: false, score: 0, reason: 'JSON root is not an object' };
      }
      const keys = Array.isArray(spec.keys)
        ? spec.keys
        : Array.isArray(spec.expected)
          ? spec.expected
          : [];
      if (keys.length === 0) {
        return { pass: true, score: 1, reason: 'Valid JSON object (no required keys specified)' };
      }
      const present = keys.filter((k) => hasPath(parsed, k));
      const score = present.length / keys.length;
      const pass = present.length === keys.length;
      const missing = keys.filter((k) => !hasPath(parsed, k));
      return {
        pass,
        score,
        reason: pass
          ? `Valid JSON with all ${keys.length} required key(s)`
          : `Missing key(s): ${missing.join(', ')}`,
      };
    }
  }
}

/**
 * Check whether a dot-separated key path exists on an object.
 * @param {object} obj
 * @param {string} path
 * @returns {boolean}
 */
function hasPath(obj, path) {
  if (Object.prototype.hasOwnProperty.call(obj, path)) {
    return obj[path] !== undefined;
  }
  const parts = String(path).split('.');
  let current = obj;
  for (const part of parts) {
    if (current === null || typeof current !== 'object' || !Object.prototype.hasOwnProperty.call(current, part)) {
      return false;
    }
    current = current[part];
  }
  return current !== undefined;
}
