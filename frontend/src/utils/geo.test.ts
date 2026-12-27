import { expect, test } from 'vitest'
import { stepTowards } from '@/demo/simulatedGps'
import { distanceMeters, mainCluster } from './geo'

const city = [{ lat: 23.02, lng: 72.57 }, { lat: 23.03, lng: 72.58 }, { lat: 23.01, lng: 72.56 }]

test('distance matches a known value', () => {
  expect(distanceMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111_195, -1)
})

test('far-away points do not decide what the map shows', () => {
  expect(mainCluster([{ lat: -33, lng: -70 }, ...city])).toEqual(city)
  expect(mainCluster([{ lat: -33, lng: -70 }, { lat: 13, lng: 77 }, ...city.slice(0, 2)])).toEqual(city.slice(0, 2))
  expect(mainCluster([])).toEqual([])
})

test('the simulated rider moves by the given distance and stops at the target', () => {
  const next = stepTowards(city[0], city[1], 250)
  expect(distanceMeters(city[0], next)).toBeCloseTo(250, 0)
  expect(stepTowards(city[0], city[1], 1e6)).toEqual(city[1])
  expect(stepTowards(city[0], null, 250)).toEqual(city[0])
})
