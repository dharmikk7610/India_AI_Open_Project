export interface SseMessage {
  event: string
  data: string
  id?: string
}

/** Incremental text/event-stream parser: feed it chunks split anywhere, get complete messages back. */
export function createSseParser() {
  let buffer = ''
  let event = ''
  let data: string[] = []
  let id: string | undefined

  return (chunk: string): SseMessage[] => {
    buffer += chunk
    const messages: SseMessage[] = []
    let end: number
    while ((end = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, end).replace(/\r$/, '')
      buffer = buffer.slice(end + 1)
      if (line === '') {
        if (data.length) messages.push({ event: event || 'message', data: data.join('\n'), id })
        event = ''
        data = []
        id = undefined
        continue
      }
      const colon = line.indexOf(':')
      const field = colon < 0 ? line : line.slice(0, colon)
      const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '')
      if (field === 'event') event = value
      else if (field === 'data') data.push(value)
      else if (field === 'id') id = value
    }
    return messages
  }
}
