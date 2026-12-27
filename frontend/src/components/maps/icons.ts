import L from 'leaflet'

// Lucide outlines (ISC licence), inlined because Leaflet markers take HTML rather than React elements.
const GLYPHS = {
  store: '<path d="M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5"/><path d="M4 9v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9"/><path d="M2 7l2-4h16l2 4v1a3 3 0 0 1-5 2 3 3 0 0 1-5 0 3 3 0 0 1-5 0A3 3 0 0 1 2 8z"/>',
  home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .7-1.500l7-6a2 2 0 0 1 2.600 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  bike: '<circle cx="18.500" cy="17.500" r="3.500"/><circle cx="5.500" cy="17.500" r="3.500"/><circle cx="15" cy="5" r="1"/><path d="M12 17.500V14l-3-3 4-3 2 3h2"/>',
  box: '<path d="M11 21.700a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.700V8a2 2 0 0 0-1-1.700l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.700z"/><path d="M12 22V12"/><path d="M3.300 7 12 12l8.700-5"/>',
}

export const PIN_COLORS = {
  brand: '#D13A25', dark: '#2B2623', info: '#24598F', success: '#1F7A43', pending: '#A65300', muted: '#8A817A',
}

const cache = new Map<string, L.DivIcon>()

export function pin(glyph: keyof typeof GLYPHS, color: keyof typeof PIN_COLORS, options: { moving?: boolean; size?: number } = {}) {
  const { moving = false, size = 36 } = options
  const key = `${glyph}|${color}|${moving}|${size}`
  let icon = cache.get(key)
  if (!icon) {
    icon = L.divIcon({
      className: `map-pin ${moving ? 'map-pin-moving' : ''}`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      popupAnchor: [0, -size / 2],
      html: `<span style="display:grid;place-items:center;width:${size}px;height:${size}px;border-radius:999px;background:${PIN_COLORS[color]};border:3px solid #fff;box-shadow:0 2px 6px rgb(0 0 0/.35)">`
        + `<svg width="${size / 2}" height="${size / 2}" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GLYPHS[glyph]}</svg></span>`,
    })
    cache.set(key, icon)
  }
  return icon
}
