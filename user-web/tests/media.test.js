import test from 'node:test'
import assert from 'node:assert/strict'
import { mediaSrc } from '../src/media.js'

test('cloud media uses the browser API route and preserves the original ticket', () => {
  const path = '/api/files/assets/12345678-1234-1234-1234-123456789abc.jpg?ticket=sample.signature'
  for (const prefix of ['', 'http://localhost:8080', 'http://127.0.0.1:8080']) {
    assert.equal(mediaSrc(prefix + path), path)
    assert.equal(mediaSrc(prefix + path, 'https://example.org/api/'), 'https://example.org' + path)
  }
  assert.equal(mediaSrc('/uploads/scenery/map-lihu.jpg', 'https://example.org/api'), 'https://example.org/uploads/scenery/map-lihu.jpg')
})

test('unrelated URLs and empty media are not rewritten', () => {
  for (const src of [null, '', 'https://example.org/pic.jpg', 'http://localhost:8080/other', 'http://localhost:8080/api/files/assets/../other']) {
    assert.equal(mediaSrc(src), src)
  }
})

test('media renderer does not modify the reference sent back to the API', () => {
  const raw = 'http://localhost:8080/api/files/assets/12345678-1234-1234-1234-123456789abc.png?ticket=demo.abc'
  const draft = { imageUrls: [raw] }
  assert.equal(mediaSrc(draft.imageUrls[0]), raw.slice('http://localhost:8080'.length))
  assert.deepEqual(draft.imageUrls, [raw])
})
