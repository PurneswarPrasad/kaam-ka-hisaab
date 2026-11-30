import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asFileUri, uploadFileXhr } from '../src/voice/upload';

class FakeXhr {
  static last: FakeXhr;
  method = ''; url = ''; timeout = 0; status = 0; responseText = ''; body: unknown;
  headers: Record<string, string> = {};
  onload: (() => void) | null = null; onerror: (() => void) | null = null; ontimeout: (() => void) | null = null;
  constructor() { FakeXhr.last = this; }
  open(m: string, u: string) { this.method = m; this.url = u; }
  setRequestHeader(k: string, v: string) { this.headers[k] = v; }
  send(b: unknown) { this.body = b; }
}

test('native upload uses XHR with a multipart body and parses JSON', async () => {
  const p = uploadFileXhr('http://mac:8080/api/stt', { uri: '/data/rec.m4a', name: 'speech.m4a', type: 'audio/mp4' }, 30000, FakeXhr as never);
  const x = FakeXhr.last;
  assert.equal(x.method, 'POST');
  assert.equal(x.url, 'http://mac:8080/api/stt');
  assert.equal(x.timeout, 30000);
  assert.ok(x.body instanceof FormData);
  x.status = 200; x.responseText = '{"text":"अक्टूबर में 12 दिन"}'; x.onload!();
  assert.deepEqual(await p, { status: 200, json: { text: 'अक्टूबर में 12 दिन' } });
});

test('native upload reports network errors and timeouts', async () => {
  const p = uploadFileXhr('http://x/api/stt', { uri: 'file:///a.m4a', name: 'a.m4a', type: 'audio/mp4' }, 5000, FakeXhr as never);
  FakeXhr.last.onerror!();
  await assert.rejects(p, /network error/);
  const q = uploadFileXhr('http://x/api/stt', { uri: 'file:///a.m4a', name: 'a.m4a', type: 'audio/mp4' }, 5000, FakeXhr as never);
  FakeXhr.last.ontimeout!();
  await assert.rejects(q, /timed out after 5 s/);
});

test('recording paths become file:// URIs', () => {
  assert.equal(asFileUri('/data/user/0/rec.m4a'), 'file:///data/user/0/rec.m4a');
  assert.equal(asFileUri('file:///var/rec.m4a'), 'file:///var/rec.m4a');
});
