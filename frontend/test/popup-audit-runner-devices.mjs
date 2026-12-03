// Shared device list for the popup/dropdown runners.
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD_UA = 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
export const DEVICES = [
  { name: 'iPhone SE (1st gen)', w: 320, h: 568, dpr: 2, ua: IPHONE_UA },
  { name: 'iPhone SE (2nd/3rd gen)', w: 375, h: 667, dpr: 2, ua: IPHONE_UA },
  { name: 'iPhone 14 / 15', w: 390, h: 844, dpr: 3, ua: IPHONE_UA },
  { name: 'iPhone 15 Pro Max', w: 430, h: 932, dpr: 3, ua: IPHONE_UA },
  { name: 'iPad mini (portrait)', w: 768, h: 1024, dpr: 2, ua: IPAD_UA },
  { name: 'iPad Air (portrait)', w: 820, h: 1180, dpr: 2, ua: IPAD_UA },
  { name: 'iPad Pro 12.9" (portrait)', w: 1024, h: 1366, dpr: 2, ua: IPAD_UA },
  { name: 'iPad Air (landscape)', w: 1180, h: 820, dpr: 2, ua: IPAD_UA },
];
