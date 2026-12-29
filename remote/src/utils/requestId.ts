let requestCounter = 0;

export function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  requestCounter = (requestCounter + 1) % Number.MAX_SAFE_INTEGER;

  const timestamp = Date.now().toString(36);
  const counter = requestCounter.toString(36);

  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const randomHex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `req-${timestamp}-${counter}-${randomHex}`;
  }

  const fallbackRandom = Math.random().toString(36).slice(2, 12);
  return `req-${timestamp}-${counter}-${fallbackRandom}`;
}
