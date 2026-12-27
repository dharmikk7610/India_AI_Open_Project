import { expect, test } from 'vitest'
import { createSseParser } from './sseParser'

const STREAM = 'event:snapshot\nid:7-1\ndata:{"a":1}\n\nevent: location\r\ndata: one\r\ndata: two\r\n\r\n:comment\n\n'

test('parses events however the network splits them', () => {
  for (const size of [1, 3, 7, STREAM.length]) {
    const parse = createSseParser()
    const out = []
    for (let i = 0; i < STREAM.length; i += size) out.push(...parse(STREAM.slice(i, i + size)))
    expect(out).toEqual([
      { event: 'snapshot', data: '{"a":1}', id: '7-1' },
      { event: 'location', data: 'one\ntwo', id: undefined },
    ])
  }
})

test('holds back an unfinished message', () => {
  const parse = createSseParser()
  expect(parse('event: status\ndata: x\n')).toEqual([])
  expect(parse('\n')).toHaveLength(1)
})
