// Built-in rates per printed page: [short/A4 paper, long paper]. Staff can change them in the admin Prices tab (settings/prices).
export const DEFAULT_RATES = {'Text only':[5,5],'With graphics':[10,15],'Minimal color':[10,10],'Full color':[25,25]};
export const COVERAGES = Object.keys(DEFAULT_RATES);
let rates = DEFAULT_RATES;
export function setRates(next) { rates = next; }
export function validRates(next) {
  return !!next && typeof next === 'object' && COVERAGES.every(c =>
    Array.isArray(next[c]) && next[c].length === 2 && next[c].every(n => Number.isInteger(n) && n >= 1 && n <= 1000));
}

export function unitRate(item) {
  if (!rates[item.coverage]) throw Error('Choose a valid print type.');
  return rates[item.coverage][item.size.startsWith('Long') ? 1 : 0];
}

export function selectedPageCount(item) {
  const count = Number(item.pageCount);
  if (!Number.isInteger(count) || count < 1 || count > 10000) throw Error('Enter the total pages for every file (1–10,000).');
  const selection = String(item.pages || '').trim();
  if (!selection) return count;
  const ranges = selection.split(',').map(part => {
    const match = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) throw Error('Use page numbers like 1-3, 5, 7-9.');
    const first = Number(match[1]), last = Number(match[2] || match[1]);
    if (first < 1 || last < first || last > count) throw Error('Selected pages must be within the file’s total page count.');
    return [first, last];
  }).sort((a,b) => a[0]-b[0]);
  let total = 0, end = 0;
  for (const [first,last] of ranges) { total += Math.max(0,last-Math.max(end,first-1)); end = Math.max(end,last); }
  return total;
}

export function filePrice(item) {
  const copies = Number(item.copies);
  if (!Number.isInteger(copies) || copies < 1 || copies > 10000) throw Error('Choose between 1 and 10,000 copies.');
  return selectedPageCount(item) * copies * unitRate(item);
}

// PPTX stores each slide in a separate ZIP entry. Read the directory only,
// without expanding untrusted archives or counting slide relationships/notes.
export function pptxSlideCount(buffer) {
  const view = new DataView(buffer);
  let end = -1;
  for (let i=buffer.byteLength-22; i>=Math.max(0,buffer.byteLength-65557); i--) {
    if (view.getUint32(i,true) === 0x06054b50 && i+22+view.getUint16(i+20,true) === buffer.byteLength) {end=i;break;}
  }
  if (end < 0 || view.getUint16(end+4,true) || view.getUint16(end+6,true)) throw Error('Cannot read presentation.');
  const entries = view.getUint16(end+10,true), size = view.getUint32(end+12,true);
  let offset = view.getUint32(end+16,true), count = 0;
  if (offset+size > end) throw Error('Invalid presentation directory.');
  const names = new Set();
  for (let i=0;i<entries;i++) {
    if (offset+46 > end || view.getUint32(offset,true)!==0x02014b50) throw Error('Invalid presentation entry.');
    const length=view.getUint16(offset+28,true), extra=view.getUint16(offset+30,true), comment=view.getUint16(offset+32,true);
    if(offset+46+length+extra+comment>end) throw Error('Invalid presentation entry.');
    const name=new TextDecoder().decode(new Uint8Array(buffer,offset+46,length));
    names.add(name);
    if(/^ppt\/slides\/slide\d+\.xml$/.test(name))count++;
    offset+=46+length+extra+comment;
  }
  if(!names.has('ppt/presentation.xml') || count<1 || count>10000) throw Error('Cannot count presentation slides.');
  return count;
}
