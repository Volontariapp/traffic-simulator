import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { ApiClient } from '../src/clients/api-client.js';

const CONTENT = 'Une belle action avec toute l’équipe.';

function sentTitle(init: RequestInit | undefined): string {
  return (JSON.parse(String(init?.body)) as { title: string }).title;
}

describe('ApiClient.createPost', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it('passe au titre suivant sur un 409 (titre deja pris), avec la meme cle d idempotence', async () => {
    const sent: string[] = [];
    const keys = new Set<string>();
    mock.method(globalThis, 'fetch', async (_url: string | URL | Request, init?: RequestInit) => {
      sent.push(sentTitle(init));
      keys.add((JSON.parse(String(init?.body)) as { idempotencyKey: string }).idempotencyKey);
      return sent.length === 1
        ? new Response('Post with title already exists', { status: 409 })
        : new Response(JSON.stringify({ id: 'post-2' }), { status: 201 });
    });
    const id = await new ApiClient('http://gw').createPost('t', {
      titles: ['Bilan : maraude, mardi 9 décembre', 'Bilan : maraude, mardi 9 décembre à 14 h 32'],
      content: CONTENT,
      fileIds: ['f-1'],
    });
    assert.equal(id, 'post-2');
    assert.deepEqual(sent, ['Bilan : maraude, mardi 9 décembre', 'Bilan : maraude, mardi 9 décembre à 14 h 32']);
    assert.equal(keys.size, 1);
  });

  it('n envoie jamais un titre non conforme', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 201 }));
    const id = await new ApiClient('http://gw').createPost('t', { titles: ['charge[1]', 'Bilan [AB12]'], content: CONTENT, fileIds: ['f-1'] });
    assert.equal(id, undefined);
    assert.equal(fetchMock.mock.callCount(), 0);
  });

  it('s arrete sur une erreur autre que 409', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => new Response('boom', { status: 500 }));
    const id = await new ApiClient('http://gw').createPost('t', {
      titles: ['Bilan : maraude du jour', 'Bilan : maraude du soir'],
      content: CONTENT,
      fileIds: ['f-1'],
    });
    assert.equal(id, undefined);
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  it('refuse un post sans image', async () => {
    const fetchMock = mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 201 }));
    const id = await new ApiClient('http://gw').createPost('t', { titles: ['Bilan : maraude du jour'], content: CONTENT });
    assert.equal(id, undefined);
    assert.equal(fetchMock.mock.callCount(), 0);
  });
});
