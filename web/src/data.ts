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
  // 台北的 demo 地點（demo 帳號預設在台北）。
  ntue: {
    id: 'ntue',
    name: '國立臺北教育大學',
    address: '臺北市大安區和平東路二段134號',
    keywords: '北教大 臺北教育大學 台北教育大學 NTUE',
    lat: 25.0244,
    lng: 121.5446,
  },
  ntueKids: {
    id: 'ntueKids',
    name: '國北教大實小',
    address: '臺北市大安區和平東路二段94號',
    keywords: '北教大實小 實驗小學 附小',
    lat: 25.0257,
    lng: 121.5424,
  },
  daanPark: {
    id: 'daanPark',
    name: '大安森林公園',
    address: '臺北市大安區新生南路二段1號',
    keywords: '大安公園 Daan Park',
    lat: 25.0298,
    lng: 121.5359,
  },
  techBuilding: {
    id: 'techBuilding',
    name: '捷運科技大樓站',
    address: '臺北市大安區復興南路二段235號',
    keywords: '科技大樓 科技大樓站 Technology Building',
    lat: 25.0261,
    lng: 121.5436,
  },
  taipeiStation: {
    id: 'taipeiStation',
    name: '臺北車站',
    address: '臺北市中正區北平西路3號',
    keywords: '台北車站 北車 Taipei Main Station',
    lat: 25.0478,
    lng: 121.517,
  },
  zhongshan: {
    id: 'zhongshan',
    name: '中山',
    address: '臺北市中山區南京西路16號（捷運中山站）',
    keywords: '中山站 南西 Zhongshan',
    lat: 25.0527,
    lng: 121.5204,
  },
  ximending: {
    id: 'ximending',
    name: '西門町商圈',
    address: '臺北市萬華區漢中街',
    keywords: '西門町 西門 Ximending',
    lat: 25.0423,
    lng: 121.5075,
  },
  // 去機場的 demo：Yu 與 Lin 住得近，走到同一個集合點上車；Isa 住在西門町，車子到門口接；一起去桃園機場。
  tpeT1: {
    id: 'tpeT1',
    name: '桃園機場第一航廈',
    address: '桃園市大園區航站南路9號',
    keywords: '桃園機場 第一航廈 T1 Taoyuan Airport Terminal 1 TPE',
    lat: 25.0811,
    lng: 121.2372,
  },
  tpeT2: {
    id: 'tpeT2',
    name: '桃園機場第二航廈',
    address: '桃園市大園區航站南路9號',
    keywords: '桃園機場 第二航廈 T2 Taoyuan Airport Terminal 2 TPE',
    lat: 25.0768,
    lng: 121.2328,
  },
  banqiaoStation: {
    id: 'banqiaoStation',
    name: '板橋車站',
    address: '新北市板橋區縣民大道二段7號',
    keywords: '板橋 板橋車站 Banqiao Station',
    lat: 25.0143,
    lng: 121.4637,
  },
  sanchongStation: {
    id: 'sanchongStation',
    name: '捷運三重站',
    address: '新北市三重區捷運路36號',
    keywords: '三重 三重站 Sanchong',
    lat: 25.0556,
    lng: 121.4847,
  },
  zhongxiaoFuxing: {
    id: 'zhongxiaoFuxing',
    name: '捷運忠孝復興站',
    address: '臺北市大安區忠孝東路四段47號',
    keywords: '忠孝復興 SOGO Zhongxiao Fuxing',
    lat: 25.0416,
    lng: 121.5437,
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
      '早上的班機，要趕去報到。',
    origin: PLACES.ntue,
    destination: PLACES.tpeT2,
    latestArrival: '07:30',
    maxWaitMin: 10,
    maxWalkMin: 5,
    maxDetourMin: 5,
    luggageCount: 1,
    accessibility: false,
    extraDemand: '',
    priority: 'time',
    extraPay: true,
    privateFloor: {
      maxFare: 1400,
      note: 'Must make check-in. Fare cap 1400.',
    },
  },
  B: {
    id: 'B',
    name: 'Lin',
    title: 'Mr.',
    rawText:
      '',
    origin: PLACES.ntueKids,
    destination: PLACES.tpeT2,
    latestArrival: '08:00',
    maxWaitMin: 15,
    maxWalkMin: 8,
    maxDetourMin: 15,
    luggageCount: 1,
    accessibility: false,
    extraDemand: '',
    priority: 'price',
    extraPay: false,
    privateFloor: {
      maxFare: 700,
      note: 'Fare cap 700. Can wait 15 min.',
    },
  },
  C: {
    id: 'C',
    name: 'Isa',
    title: 'Ms.',
    rawText:
      '兩個大行李箱，不想拖著走太遠。',
    origin: PLACES.ximending,
    destination: PLACES.tpeT2,
    latestArrival: '07:40',
    maxWaitMin: 12,
    maxWalkMin: 3,
    maxDetourMin: 10,
    luggageCount: 2,
    accessibility: false,
    extraDemand: '',
    priority: 'walk',
    extraPay: false,
    privateFloor: {
      maxFare: 1000,
      note: 'Two big suitcases. Cap 1000.',
    },
  },
  D: {
    id: 'D',
    name: 'Maggie',
    title: 'Ms.',
    rawText:
      '兩個大行李箱，上下車需要一點時間。',
    origin: PLACES.banqiaoStation,
    destination: PLACES.tpeT2,
    latestArrival: '07:50',
    maxWaitMin: 8,
    maxWalkMin: 15,
    maxDetourMin: 15,
    luggageCount: 2,
    accessibility: false,
    extraDemand: '',
    priority: 'direct',
    extraPay: false,
    privateFloor: {
      maxFare: 900,
      note: 'Two big suitcases. Fare cap 900.',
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

// 測試用的新竹走廊人設：需求跟 demo 人設一樣，但上下車點、步行上限、備註是舊的新竹版本。
// 引擎與伺服器的情境測試（牆、pitch、成團）是照這組固定的位置調的，
// 所以改 demo 地點時，這些測試不會跟著變。
const HSINCHU_TRIPS: Record<
  RiderId,
  Pick<RiderDemand, 'origin' | 'destination' | 'maxWalkMin' | 'maxDetourMin' | 'rawText' | 'luggageCount'>
> = {
  A: {
    origin: PLACES.hsinchuStation,
    destination: PLACES.nthuGym,
    maxWalkMin: 8,
    maxDetourMin: 20,
    rawText: '等一下要開會，有點趕。',
    luggageCount: 0,
  },
  B: {
    origin: PLACES.hsinchuBeida,
    destination: PLACES.nthuLibrary,
    maxWalkMin: 10,
    maxDetourMin: 18,
    rawText: '',
    luggageCount: 0,
  },
  C: {
    origin: PLACES.hsinchuDongmen,
    destination: PLACES.nthuMainGate,
    maxWalkMin: 6,
    maxDetourMin: 15,
    rawText: '兩個大行李箱，上下車需要一點時間。',
    luggageCount: 2,
  },
  D: {
    origin: PLACES.hsinchuStation,
    destination: PLACES.nthuGym,
    maxWalkMin: 10,
    maxDetourMin: 10,
    rawText: '',
    luggageCount: 0,
  },
}

export function cloneHsinchuRider(id: RiderId): RiderDemand {
  const trip = HSINCHU_TRIPS[id]
  return {
    ...cloneRider(id),
    ...trip,
    origin: trip.origin ? { ...trip.origin } : null,
    destination: trip.destination ? { ...trip.destination } : null,
  }
}
