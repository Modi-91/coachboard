import { ProviderError } from '@/core/agent';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** An https page cannot call a plain-http server other than this computer (mixed content). */
export function isMixedContent(url: string, pageProtocol = globalThis.location?.protocol): boolean {
  try {
    const target = new URL(url);
    return (
      pageProtocol === 'https:' && target.protocol === 'http:' && !LOCAL_HOSTS.has(target.hostname)
    );
  } catch {
    return false;
  }
}

/**
 * A failed fetch says nothing about why it failed. A second request in "no-cors" mode tells
 * the two cases apart: if it gets through, the server is up and only blocks this site (CORS);
 * if it fails too, the server cannot be reached.
 */
async function diagnoseNetworkFailure(url: string): Promise<ProviderError> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    await fetch(url, { mode: 'no-cors', signal: controller.signal, cache: 'no-store' });
    return new ProviderError('cors', 'Blocked by the browser (CORS)');
  } catch {
    return new ProviderError('unreachable', 'Server unreachable');
  } finally {
    clearTimeout(timer);
  }
}

export function isAbort(error: unknown, signal?: AbortSignal): boolean {
  return Boolean(signal?.aborted) || (error instanceof DOMException && error.name === 'AbortError');
}

/** fetch() whose failures are sorted into kinds the settings screen can explain. */
export async function providerFetch(url: string, init: RequestInit): Promise<Response> {
  if (isMixedContent(url)) throw new ProviderError('mixed_content', 'Mixed content blocked');
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if (isAbort(error, init.signal ?? undefined)) throw new ProviderError('aborted');
    throw await diagnoseNetworkFailure(url);
  }
  if (response.ok) return response;
  throw await httpError(response);
}

/** Error body message, as OpenAI-style and Anthropic-style APIs return it. */
async function errorMessage(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  try {
    const body = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
    if (typeof body.error === 'string') return body.error;
    return body.error?.message ?? body.message ?? text;
  } catch {
    return text || response.statusText;
  }
}

export async function httpError(response: Response): Promise<ProviderError> {
  const message = (await errorMessage(response)).slice(0, 300);
  return statusError(response.status, message);
}

export function statusError(status: number, message: string): ProviderError {
  if (status === 401 || status === 403) return new ProviderError('invalid_key', message, status);
  if (status === 404) return new ProviderError('model_not_found', message, status);
  if (status === 429) return new ProviderError('rate_limit', message, status);
  if (status >= 500) return new ProviderError('server', message, status);
  if (/tool/i.test(message) && /support/i.test(message)) {
    return new ProviderError('tools_unsupported', message, status);
  }
  return new ProviderError('bad_request', message, status);
}
