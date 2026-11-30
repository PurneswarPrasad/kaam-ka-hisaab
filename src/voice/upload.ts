// Native audio upload. In Expo SDK 58 the global fetch (expo/fetch) rejects React Native
// FormData file parts ({ uri, name, type }) with "Unsupported FormDataPart implementation",
// so phones upload recordings with XMLHttpRequest, which goes through React Native's own
// networking layer and understands those file parts.

export interface UploadResponse { status: number; json: Record<string, unknown> }

type Xhr = {
  open: (method: string, url: string) => void;
  send: (body: unknown) => void;
  setRequestHeader: (k: string, v: string) => void;
  timeout: number;
  status: number;
  responseText: string;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  ontimeout: (() => void) | null;
};

/** Make sure a recording path is a file:// URI (some Android builds return a bare path). */
export function asFileUri(uri: string): string {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(uri) ? uri : `file://${uri.startsWith('/') ? '' : '/'}${uri}`;
}

export function uploadFileXhr(
  url: string,
  file: { uri: string; name: string; type: string },
  timeoutMs = 30000,
  XhrImpl: new () => Xhr = (globalThis as unknown as { XMLHttpRequest: new () => Xhr }).XMLHttpRequest,
): Promise<UploadResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XhrImpl();
    xhr.open('POST', url);
    xhr.timeout = timeoutMs;
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.onload = () => {
      let json: Record<string, unknown> = {};
      try { json = JSON.parse(xhr.responseText || '{}'); } catch { /* non-JSON error page */ }
      resolve({ status: xhr.status, json });
    };
    xhr.onerror = () => reject(new Error('network error (is the server running and on the same Wi-Fi?)'));
    xhr.ontimeout = () => reject(new Error(`timed out after ${Math.round(timeoutMs / 1000)} s`));
    const form = new FormData();
    form.append('file', { uri: asFileUri(file.uri), name: file.name, type: file.type } as unknown as Blob);
    xhr.send(form);
  });
}
