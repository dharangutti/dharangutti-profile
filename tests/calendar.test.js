import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseAlmanac, upcomingEvents } from "../generate-events.js";

// Exercise the two half-year columns and rows with omitted months and minutes.
function sample(year) {
  return `<h1 class="smallcaps">${year} Sky Event Almanac</h1>
    <table class="datatab"><tr><td><pre>Date GMT Event
Jan 04  04  Quadrantid Meteor Shower
Feb 06  16:00  Annular Solar Eclipse; mag=0.928
    20  23:13  Pen. Lunar Eclipse; mag=0.927
Mar 20  20:25  Vernal Equinox
Apr 23  01  Lyrid Meteor Shower
May 05  14  Eta-Aquarid Meteor Shower
Jun 21  14:11  Summer Solstice
</pre></td><td><pre>Date GMT Event
Jul 18  16:03  Pen. Lunar Eclipse; mag=0.002
    28  16  Delta-Aquarid Meteor Shower
Aug 02  10:07  Total Solar Eclipse; mag=1.079
    13  08  Perseid Meteor Shower
Sep 23  06:02  Autumnal Equinox
Oct 22  00  Orionid Meteor Shower
Nov 06  01  S Taurid Meteor Shower
    13  00  N Taurid Meteor Shower
    18  06  Leonid Meteor Shower
    25  01  Venus 0.3&#176S of Mars
Dec 14  20  Geminid Meteor Shower
    22  02:43  Winter Solstice
    23  04  Ursid Meteor Shower
</pre></td></tr></table>`;
}

test("almanac predictions retain GMT dates, omitted fields and eclipse map identifiers", () => {
  const events = parseAlmanac(sample(2027), 2027);
  const lunar = events.find(e => e.title === "Penumbral Lunar Eclipse");
  assert.equal(lunar.start, "2027-02-20T23:13:00.000Z");
  assert.match(lunar.link, /LE2027Feb20N\.pdf$/);
  const solar = events.find(e => e.title === "Total Solar Eclipse");
  assert.match(solar.link, /SE2027Aug02T\.GIF$/);
  assert.equal(events.find(e => e.title.includes("Venus")).start, "2027-11-25T01:00:00.000Z");
});

test("the scheduled update rolls forward through two complete future years", async () => {
  const events = await upcomingEvents(new Date("2027-12-22T12:00Z"), async url => {
    const year = url.match(/(\d{4})gmt/)[1];
    return new Response(sample(year));
  });
  assert.equal(events[0].start, "2027-12-23T04:00:00.000Z");
  assert.equal(events.at(-1).start, "2029-12-23T04:00:00.000Z");
  assert.equal(new Set(events.map(e => e.id)).size, events.length);
});

test("failed or incomplete sources stop the update", async () => {
  assert.throws(() => parseAlmanac(sample(2027).replace("Total Solar Eclipse", ""), 2027), /Incomplete/);
  assert.throws(() => parseAlmanac(sample(2027), 2028), /Unexpected/);
  await assert.rejects(upcomingEvents(new Date(), async () => new Response(null, { status: 503 })), /503/);
});

test("published predictions are ordered, unique and have explanations and sources", () => {
  const events = JSON.parse(readFileSync(new URL("../data/events.json", import.meta.url)));
  assert.ok(events.length > 0);
  assert.equal(new Set(events.map(e => e.id)).size, events.length);
  for (const [i, event] of events.entries()) {
    assert.equal(new Date(event.start).toISOString(), event.start);
    if (i) assert.ok(event.start >= events[i - 1].start);
    assert.ok(event.explanation && event.location);
    assert.match(event.link, /^https:\/\/(www\.astropixels\.com|eclipse\.gsfc\.nasa\.gov)\//);
  }
});
