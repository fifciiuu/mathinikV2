import type { InputMode, SanitizeResult } from '../types.ts';

function emptyResult(): SanitizeResult {
  return {
    cleaned: '',
    isEmpty: true,
    isValid: false,
    parsedValue: null,
  };
}

function sanitizeInteger(raw: string): SanitizeResult {
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits.length === 0) {
    return emptyResult();
  }
  const cleaned = digits.replace(/^0+(?=\d)/, '');
  const parsed = Number.parseInt(cleaned, 10);
  if (!Number.isSafeInteger(parsed)) {
    return {
      cleaned,
      isEmpty: false,
      isValid: false,
      parsedValue: null,
    };
  }
  return {
    cleaned,
    isEmpty: false,
    isValid: true,
    parsedValue: parsed,
  };
}

function sanitizeDecimal(raw: string): SanitizeResult {
  let kept = '';
  let seenDot = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i] as string;
    if (ch >= '0' && ch <= '9') {
      kept += ch;
    } else if (ch === '.' && !seenDot) {
      kept += '.';
      seenDot = true;
    }
  }

  if (kept.length === 0) {
    return emptyResult();
  }
  if (kept === '.') {
    return {
      cleaned: '.',
      isEmpty: false,
      isValid: false,
      parsedValue: null,
    };
  }

  const dotIdx = kept.indexOf('.');
  let cleaned: string;
  if (dotIdx === -1) {
    cleaned = kept.replace(/^0+(?=\d)/, '');
  } else {
    const rawInt = kept.slice(0, dotIdx);
    const rawFrac = kept.slice(dotIdx + 1).replace(/0+$/, '');
    const normInt = rawInt.length === 0 ? '0' : rawInt.replace(/^0+(?=\d)/, '');
    cleaned = rawFrac.length > 0 ? `${normInt}.${rawFrac}` : normInt;
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return {
      cleaned,
      isEmpty: false,
      isValid: false,
      parsedValue: null,
    };
  }
  return {
    cleaned,
    isEmpty: false,
    isValid: true,
    parsedValue: parsed,
  };
}

function sanitizeBinary(raw: string): SanitizeResult {
  const withoutPrefix = raw.replace(/^\s*0[bB]/, '');
  const bits = withoutPrefix.replace(/[^01]/g, '');
  if (bits.length === 0) {
    return emptyResult();
  }
  const cleaned = bits.replace(/^0+(?=\d)/, '');
  const parsed = Number.parseInt(cleaned, 2);
  if (!Number.isSafeInteger(parsed)) {
    return {
      cleaned,
      isEmpty: false,
      isValid: false,
      parsedValue: null,
    };
  }
  return {
    cleaned,
    isEmpty: false,
    isValid: true,
    parsedValue: parsed,
  };
}

function sanitizeHex(raw: string): SanitizeResult {
  const withoutPrefix = raw.replace(/^\s*0[xX]/, '');
  const hex = withoutPrefix.toUpperCase().replace(/[^0-9A-F]/g, '');
  if (hex.length === 0) {
    return emptyResult();
  }
  // Lookahead [0-9A-F] strips leading zeros before hex letters (e.g. "0A" -> "A") while keeping "0"
  const cleaned = hex.replace(/^0+(?=[0-9A-F])/, '');
  const parsed = Number.parseInt(cleaned, 16);
  if (!Number.isSafeInteger(parsed)) {
    return {
      cleaned,
      isEmpty: false,
      isValid: false,
      parsedValue: null,
    };
  }
  return {
    cleaned,
    isEmpty: false,
    isValid: true,
    parsedValue: parsed,
  };
}

export function sanitizeInput(raw: string, mode: InputMode): SanitizeResult {
  switch (mode) {
    case 'INTEGER':
      return sanitizeInteger(raw);
    case 'DECIMAL':
      return sanitizeDecimal(raw);
    case 'BINARY':
      return sanitizeBinary(raw);
    case 'HEX':
      return sanitizeHex(raw);
  }
}

export function sanitizeLiveKeystrokes(
  raw: string,
  mode: InputMode,
  maxLength = 12,
): string {
  const ceiling = Math.max(1, Math.floor(maxLength));
  switch (mode) {
    case 'INTEGER':
      return raw.replace(/[^0-9]/g, '').slice(0, ceiling);
    case 'DECIMAL': {
      let out = '';
      let seenDot = false;
      for (let i = 0; i < raw.length && out.length < ceiling; i += 1) {
        const ch = raw[i] as string;
        if (ch >= '0' && ch <= '9') {
          out += ch;
        } else if (ch === '.' && !seenDot) {
          out += '.';
          seenDot = true;
        }
      }
      return out;
    }
    case 'BINARY':
      return raw
        .replace(/^\s*0[bB]/, '')
        .replace(/[^01]/g, '')
        .slice(0, ceiling);
    case 'HEX':
      return raw
        .replace(/^\s*0[xX]/, '')
        .toUpperCase()
        .replace(/[^0-9A-F]/g, '')
        .slice(0, ceiling);
  }
}
