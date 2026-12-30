import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const almanac = year => `https://www.astropixels.com/almanac/almanac21/almanac${year}gmt.html`;

// Facts and peak times come from Fred Espenak's annual GMT Sky Event Almanacs.
// A single instant is a prediction, not a viewing window at the reader's location.
function describe(event, date) {
  const eclipse = event.match(/^(Pen\.|Partial|Total|Annular|Hybrid) (Lunar|Solar) Eclipse/);
  if (eclipse) {
    const type = eclipse[1] === 'Pen.' ? 'Penumbral' : eclipse[1];
    const solar = eclipse[2] === 'Solar';
    const code = solar ? 'SE' : 'LE';
    const suffix = type === 'Penumbral' ? 'N' : type[0];
    const day = date.getUTCFullYear() + months[date.getUTCMonth()] + date.toISOString().slice(8, 10);
    const explanations = {
      'Penumbral Lunar': 'The Moon passes through the faint outer part of Earth’s shadow. The dimming can be too subtle to see.',
      'Partial Lunar': 'Part of the Moon enters Earth’s dark inner shadow, leaving a curved edge across the lunar surface.',
      'Total Lunar': 'The whole Moon enters Earth’s inner shadow. Sunlight filtered through Earth’s atmosphere can give it a copper color.',
      'Total Solar': 'The Moon covers the Sun completely along a narrow path. Outside that path, some observers see a partial eclipse.',
      'Annular Solar': 'The Moon appears smaller than the Sun. Along the central path a bright ring of sunlight remains around the Moon.',
      'Partial Solar': 'From parts of Earth the Moon covers a portion of the Sun’s disk.',
      'Hybrid Solar': 'Earth’s curvature makes the eclipse appear total along some parts of the path and annular along others.',
    };
    return {
      title: `${type} ${eclipse[2]} Eclipse`,
      location: 'Global maximum · see NASA’s visibility map',
      explanation: explanations[`${type} ${eclipse[2]}`] +
        (solar ? ' Use certified solar viewers for every partial or annular phase. Ordinary sunglasses are unsafe.' : ''),
      link: `https://eclipse.gsfc.nasa.gov/${code}plot/${code}plot2001/${code}${day}${suffix}.${solar ? 'GIF' : 'pdf'}`,
    };
  }

  if (event.endsWith(' Meteor Shower')) {
    const name = event.replace(/^S Taurid/, 'Southern Taurid').replace(/^N Taurid/, 'Northern Taurid');
    return {
      title: name,
      location: 'Approximate peak · dark skies',
      explanation: 'Earth crosses a stream of dust and rock. The particles heat the air as they enter the atmosphere, making bright streaks. Look from a dark site on the nights around the predicted peak.',
    };
  }

  const opposition = event.match(/^(Mars|Jupiter|Saturn|Uranus|Neptune) at Opposition$/);
  if (opposition) {
    const planet = opposition[1];
    return {
      title: `${planet} at Opposition`,
      location: ['Uranus', 'Neptune'].includes(planet) ? 'Night sky · telescope recommended' : 'Night sky · look east after sunset',
      explanation: `${planet} lies opposite the Sun in our sky. It rises around sunset and is usually highest around local midnight, making this a good time to observe it.`,
    };
  }

  const pair = event.match(/^(Mercury|Venus|Mars|Jupiter|Saturn) ([\d.]+)°([NS]) of (Moon|Mercury|Venus|Mars|Jupiter|Saturn)\b/);
  if (pair) {
    const [, planet, angle, direction, other] = pair;
    if (Number(angle) > (other === 'Moon' ? 2 : 3)) return;
    const body = other === 'Moon' ? 'the Moon' : other;
    return {
      title: `${planet} and ${body} in Conjunction`,
      location: 'Visibility depends on local sky conditions',
      explanation: `${planet} passes about ${angle}° ${direction === 'N' ? 'north' : 'south'} of ${body} as viewed from Earth’s center. The objects appear close because of our line of sight. Their apparent separation and visibility depend on your location and the time of day.`,
    };
  }

  const season = event.match(/^(Vernal|Autumnal|Summer|Winter) (Equinox|Solstice)$/);
  if (season) {
    const month = date.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
    const north = date.getUTCMonth() === 5;
    return {
      title: `${month} ${season[2]}`,
      location: 'Worldwide · seasonal milestone',
      explanation: season[2] === 'Equinox'
        ? 'The Sun crosses the celestial equator. Day and night are roughly equal in length across much of Earth.'
        : `Earth’s tilted axis brings the Sun to its ${north ? 'northernmost' : 'southernmost'} position in the sky. This marks the longest day of the year in the ${north ? 'Northern' : 'Southern'} Hemisphere and the shortest in the other.`,
    };
  }
}

export function parseAlmanac(html, year) {
  const doc = new JSDOM(html).window.document;
  const blocks = doc.querySelectorAll('table.datatab pre');
  if (!doc.querySelector('h1.smallcaps')?.textContent.includes(String(year)) || blocks.length !== 2) {
    throw new Error(`Unexpected Sky Event Almanac for ${year}`);
  }
  const events = [];
  const seenMonths = new Set();
  for (const block of blocks) {
    if (!/Date\s+GMT\s+Event/.test(block.textContent)) throw new Error('Expected GMT times');
    // The month appears only on its first row. Some predictions give only an hour.
    let month;
    for (const line of block.textContent.split('\n')) {
      const row = line.trim().match(/^(?:([A-Z][a-z]{2})\s+)?(\d{2})\s+(\d{2})(?::(\d{2}))?\s+(.+)$/);
      if (!row) continue;
      const [, label, day, hour, minute = '00', text] = row;
      if (label) month = months.indexOf(label);
      const date = new Date(Date.UTC(year, month, Number(day), Number(hour), Number(minute)));
      if (date.getUTCMonth() !== month || date.getUTCHours() !== Number(hour) || date.getUTCMinutes() !== Number(minute)) {
        throw new Error(`Unexpected date in ${year}: ${line}`);
      }
      seenMonths.add(month);
      const info = describe(text, date);
      if (!info) continue;
      const start = date.toISOString();
      const slug = info.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      events.push({
        id: `${slug}-${start.slice(0, 10)}`,
        title: info.title,
        start,
        end: null,
        location: info.location,
        explanation: info.explanation,
        link: info.link || almanac(year),
      });
    }
  }
  const count = pattern => events.filter(event => pattern.test(event.title)).length;
  if (seenMonths.size !== 12 || count(/Equinox|Solstice/) !== 4 ||
      count(/Meteor Shower/) < 10 || count(/Solar Eclipse/) < 2 || count(/Lunar Eclipse/) < 2) {
    throw new Error(`Incomplete Sky Event Almanac for ${year}. Keeping the current feed.`);
  }
  return events;
}

export async function upcomingEvents(now, request = fetch) {
  // Always cover the remainder of this year and two full years after it.
  const first = now.getUTCFullYear();
  const events = [];
  for (const year of [first, first + 1, first + 2]) {
    const response = await request(almanac(year), { signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`Almanac for ${year} returned HTTP ${response.status}`);
    events.push(...parseAlmanac(await response.text(), year));
  }
  if (new Set(events.map(event => event.id)).size !== events.length) {
    throw new Error('Duplicate event IDs. Keeping the current feed.');
  }
  return events.filter(event => Date.parse(event.start) >= now.getTime())
    .sort((a, b) => a.start.localeCompare(b.start));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Only replace the published data after every source has passed validation.
  const events = await upcomingEvents(new Date());
  await writeFile(new URL('./data/events.json', import.meta.url), JSON.stringify(events, null, 2) + '\n');
  console.log(`Generated ${events.length} events through ${events.at(-1).start.slice(0, 10)}.`);
}
