import { expect, test } from 'vitest'
import { toPing } from './gps'

test('converts speed and leaves out what the device does not know', () => {
  expect(toPing({ latitude: 23, longitude: 72, heading: 90, speed: 10 })).toEqual({ lat: 23, lng: 72, heading: 90, speed: 36 })
  expect(toPing({ latitude: 23, longitude: 72, heading: NaN, speed: null })).toEqual({ lat: 23, lng: 72 })
})

test('refuses impossible positions, including the 0,0 of a broken sensor', () => {
  for (const [latitude, longitude] of [[0, 0], [91, 0], [10, 181], [NaN, 5]]) expect(toPing({ latitude, longitude, heading: null, speed: null })).toBeNull()
})
