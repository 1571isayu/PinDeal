// 地圖底圖：OpenStreetMap 標準圖磚，不需要 key。
// CARTO 的圖磚現在要 API key，沒有 key 時只會出現「API KEY REQUIRED」，所以不用。
// OSM 規定要顯示版權標示，並且不能大量抓圖磚（只給一般瀏覽使用）。
// 這個檔案不 import leaflet，測試（Node）也可以讀。
export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
export const TILE_ATTRIBUTION = '© OpenStreetMap'
export const TILE_OPTIONS = { maxZoom: 19, attribution: TILE_ATTRIBUTION }
