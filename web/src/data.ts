import type { Place, RiderDemand, RiderId } from './types.ts'

export const PLACES: Record<string, Place> = {
  nthuGym: {
    id: 'nthuGym',
    name: '清華大學體育館',
    address: '新竹市東區光復路二段101號',
    keywords: '清大 體育館 NTHU Gymnasium',
    lat: 24.7956,
    lng: 120.9925,
  },
  hsinchuStation: {
    id: 'hsinchuStation',
    name: '新竹火車站',
    address: '新竹市東區中華路二段445號',
    keywords: '新竹站 台鐵 Hsinchu Railway Station',
    lat: 24.8018,
    lng: 120.9717,
  },
  hsinchuDongmen: {
    id: 'hsinchuDongmen',
    name: '東門城',
    address: '新竹市東區東門街',
    keywords: 'Dongmen Circle',
    lat: 24.803,
    lng: 120.9706,
  },
  hsinchuBeida: {
    id: 'hsinchuBeida',
    name: '北大路市場',
    address: '新竹市北大路',
    keywords: 'Beida Road Market',
    lat: 24.8021,
    lng: 120.9734,
  },
  hsinchuGuohua: {
    id: 'hsinchuGuohua',
    name: '國華街',
    address: '新竹市東區國華街',
    keywords: 'Guohua Street',
    lat: 24.8007,
    lng: 120.9709,
  },
  nthuLibrary: {
    id: 'nthuLibrary',
    name: '清華大學圖書館',
    address: '新竹市東區光復路二段101號',
    keywords: '清大 圖書館 NTHU Library',
    lat: 24.7965,
    lng: 120.9938,
  },
  nthuMainGate: {
    id: 'nthuMainGate',
    name: '清華大學正門',
    address: '新竹市東區光復路二段',
    keywords: '清大 正門 NTHU Main Gate',
    lat: 24.795,
    lng: 120.9913,
  },
  nycuStudent: {
    id: 'nycuStudent',
    name: '陽明交通大學學生活動中心',
    address: '新竹市東區大學路1001號',
    keywords: '交大 陽明交大 學活 NYCU Student Center',
    lat: 24.7969,
    lng: 120.9918,
  },
}

export const PLACE_LIST = Object.values(PLACES)

export const YOU_ID: RiderId = 'A'

export const POSTER_RIDERS: Record<RiderId, RiderDemand> = {
  A: {
    id: 'A',
    name: 'Yu',
    title: 'Ms.',
    rawText:
      '新竹火車站上車，清大體育館下車。21:40 前要到。可以多付一點，但最多等 10 分鐘。',
    origin: PLACES.hsinchuStation,
    destination: PLACES.nthuGym,
    latestArrival: '21:40',
    maxWaitMin: 10,
    maxWalkMin: 8,
    maxDetourMin: 20,
    luggageCount: 0,
    accessibility: false,
    extraDemand: '準點優先，願意多付錢準時到。',
    priority: null,
    extraPay: true,
    privateFloor: {
      maxFare: 480,
      note: 'Hard cutoff 21:40. Fare cap 480.',
    },
  },
  B: {
    id: 'B',
    name: 'Lin',
    title: 'Mr.',
    rawText:
      '北大路市場上車，清大圖書館下車。時間彈性，想要便宜一點，最多可以等 15 分鐘。',
    origin: PLACES.hsinchuBeida,
    destination: PLACES.nthuLibrary,
    latestArrival: '08:00',
    maxWaitMin: 15,
    maxWalkMin: 10,
    maxDetourMin: 18,
    luggageCount: 0,
    accessibility: false,
    extraDemand: '便宜優先。',
    priority: null,
    extraPay: false,
    privateFloor: {
      maxFare: 280,
      note: 'Fare cap 280. Can wait 15 min.',
    },
  },
  C: {
    id: 'C',
    name: 'Chiang',
    title: 'Ms.',
    rawText:
      '東門城上車，清大正門下車。我有兩個大行李箱，需要後車廂。',
    origin: PLACES.hsinchuDongmen,
    destination: PLACES.nthuMainGate,
    latestArrival: '07:40',
    maxWaitMin: 12,
    maxWalkMin: 6,
    maxDetourMin: 15,
    luggageCount: 2,
    accessibility: false,
    extraDemand: '大行李，需要後車廂。',
    priority: null,
    extraPay: false,
    privateFloor: {
      maxFare: 320,
      note: 'Must have a trunk. Cap 320.',
    },
  },
  D: {
    id: 'D',
    name: 'Yang',
    title: 'Mr.',
    rawText:
      '新竹火車站上車，清大體育館下車。不想繞太遠，可以走到附近集合。',
    origin: PLACES.hsinchuStation,
    destination: PLACES.nthuGym,
    latestArrival: '07:50',
    maxWaitMin: 8,
    maxWalkMin: 10,
    maxDetourMin: 10,
    luggageCount: 0,
    accessibility: false,
    extraDemand: '繞路短一點，可以走到附近集合。',
    priority: null,
    extraPay: false,
    privateFloor: {
      maxFare: 260,
      note: 'Detour cap 10 min. Fare cap 260.',
    },
  },
}

// 一般帳號第一次使用時的空白表單。上下車點留空，由乘客自己選。
// 滑桿的值只是表單預設值，不是任何人的資料。
export const BLANK_DEFAULTS = {
  maxWaitMin: 10,
  maxWalkMin: 5,
  maxDetourMin: 10,
} as const

export function blankDemand(name = ''): RiderDemand {
  return {
    id: YOU_ID,
    name,
    title: '',
    rawText: '',
    origin: null,
    destination: null,
    latestArrival: '',
    maxWaitMin: BLANK_DEFAULTS.maxWaitMin,
    maxWalkMin: BLANK_DEFAULTS.maxWalkMin,
    maxDetourMin: BLANK_DEFAULTS.maxDetourMin,
    luggageCount: 0,
    accessibility: false,
    extraDemand: '',
    priority: null,
    extraPay: false,
    privateFloor: { maxFare: 0, note: '' },
  }
}

export function cloneRider(id: RiderId): RiderDemand {
  const src = POSTER_RIDERS[id]
  return {
    ...src,
    origin: src.origin ? { ...src.origin } : null,
    destination: src.destination ? { ...src.destination } : null,
    privateFloor: { ...src.privateFloor },
  }
}
