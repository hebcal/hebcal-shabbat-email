import {Location} from '@hebcal/core';
import {HDate, months} from '@hebcal/hdate';
import dayjs, {Dayjs} from 'dayjs';
import {htmlToText} from 'html-to-text';
import fs from 'node:fs';
import {htmlToTextOptions} from './common.js';
import {urlEncodeAndTrack} from './tracking.js';

const FORMAT_DOW_MONTH_DAY = 'dddd, MMMM D';
const BLANK = '<div>&nbsp;</div>';

/** Subset of a subscriber config that the seasonal greeting note depends on. */
export type SpecialNoteConfig = {
  location: Location;
  zip?: string;
  geonameid?: number;
  b: number;
  m: number;
  td: number | null;
};

function nowrap(s: string): string {
  return `<span style="white-space: nowrap">${s}</span>`;
}

/** Renders the note for the desired output format (HTML vs. plain text). */
type NoteBuilder = (isHTML: boolean) => string;

/** Shared date/location context computed once and passed to each seasonal branch. */
type NoteContext = {
  cfg: SpecialNoteConfig;
  mm: number;
  dd: number;
  yy: number;
  purimMonth: number;
  shortLocation: string | null;
  makeUrl: (holiday: string, isHTML: boolean) => string;
};

function noteRoshHashana(ctx: NoteContext): NoteBuilder | undefined {
  const {cfg, mm, dd, yy, shortLocation} = ctx;
  // for a week or two in Av and the last week or two of Elul
  if (!(
    (mm === months.AV && dd >= 16 && dd <= 26) ||
    (mm === months.ELUL && dd >= 16 && dd <= 26)
  )) {
    return undefined;
  }
  const nextYear = yy + 1;
  const fridgeLoc = cfg.zip ? `zip=${cfg.zip}` : `geonameid=${cfg.geonameid}`;
  const erevRH = dayjs(new HDate(1, months.TISHREI, nextYear).prev().greg());
  const strtime = nowrap(erevRH.format(FORMAT_DOW_MONTH_DAY));
  let url = `https://www.hebcal.com/shabbat/fridge.cgi?${fridgeLoc}&b=${cfg.b}&year=${nextYear}`;
  if (cfg.m) {
    url += `&m=${cfg.m}`;
  } else if (cfg.td !== null) {
    url += `&M=on&td=${cfg.td}`;
  }
  url = urlEncodeAndTrack(url);
  const rhNameSpan = nowrap(`Rosh Hashana ${nextYear}`);
  return () => `Shana Tova! We wish you a happy and healthy New Year.
${rhNameSpan} begins at sundown on ${strtime}.
<br><br>Print your <a
style="color:#356635" href="${url}">${shortLocation} ${nextYear} year-at-a-glance</a>
for Shabbat and holiday candle-lighting times on a single page.`;
}

function noteBetweenRhYk(ctx: NoteContext): NoteBuilder | undefined {
  const {mm, dd, yy, makeUrl} = ctx;
  if (!(mm === months.TISHREI && dd <= 9)) {
    return undefined;
  }
  // between RH & YK
  const erevYK = dayjs(new HDate(9, months.TISHREI, yy).greg());
  const strtime = nowrap(erevYK.format(FORMAT_DOW_MONTH_DAY));
  return isHTML => `G’mar Chatima Tova! We wish you a good inscription in the Book of Life.
<br><a style="color:#356635" href="${makeUrl('yom-kippur', isHTML)}">Yom Kippur ${yy}</a>
begins at sundown on ${strtime}.`;
}

function noteSukkotPesach(ctx: NoteContext): NoteBuilder | undefined {
  const {mm, dd} = ctx;
  if (!(
    (mm === months.TISHREI && dd >= 17 && dd <= 21) ||
    (mm === months.NISAN && dd >= 17 && dd <= 20)
  )) {
    return undefined;
  }
  const holiday = mm === months.TISHREI ? 'Sukkot' : 'Pesach';
  return () => `Moadim L’Simcha! We wish you a very happy ${holiday}.`;
}

function notePurim(ctx: NoteContext): NoteBuilder | undefined {
  const {mm, dd, yy, purimMonth, makeUrl} = ctx;
  if (!(mm === purimMonth && dd >= 2 && dd <= 10)) {
    return undefined;
  }
  // show Purim greeting 1.5 weeks before
  const erevPurim = dayjs(new HDate(13, purimMonth, yy).greg());
  const strtime = nowrap(erevPurim.format(FORMAT_DOW_MONTH_DAY));
  return isHTML => `Chag Purim Sameach!
<a style="color:#356635" href="${makeUrl('purim', isHTML)}">Purim ${yy}</a>
begins at sundown on ${strtime}.`;
}

function notePesach(ctx: NoteContext): NoteBuilder | undefined {
  const {mm, dd, yy, purimMonth, makeUrl} = ctx;
  if (!(
    (mm === purimMonth && dd >= 17 && dd <= 25) ||
    (mm === months.NISAN && dd >= 2 && dd <= 9)
  )) {
    return undefined;
  }
  // show Pesach greeting shortly after Purim and ~2 weeks before
  const erevPesach = dayjs(new HDate(14, months.NISAN, yy).greg());
  const strtime = nowrap(erevPesach.format(FORMAT_DOW_MONTH_DAY));
  return isHTML => `Chag Kasher v’Sameach! We wish you a happy
<a style="color:#356635" href="${makeUrl('pesach', isHTML)}">Pesach ${yy}</a>.
<br>Passover begins at sundown on ${strtime}.`;
}

function noteChanukah(ctx: NoteContext): NoteBuilder | undefined {
  const {mm, dd, yy, makeUrl} = ctx;
  if (!(mm === months.KISLEV && dd >= 1 && dd <= 13)) {
    return undefined;
  }
  // for the first 2 weeks of Kislev, show Chanukah greeting
  const erevChanukah = dayjs(new HDate(24, months.KISLEV, yy).greg());
  const dow = erevChanukah.day();
  const strtime = nowrap(erevChanukah.format(FORMAT_DOW_MONTH_DAY));
  let when = 'at sundown';
  if (dow === 5) {
    when = 'before sundown';
  } else if (dow === 6) {
    when = 'at nightfall';
  }
  return isHTML => `Chag Urim Sameach! Light the first
<a style="color:#356635" href="${makeUrl('chanukah', isHTML)}">Chanukah candle</a>
${when} on ${strtime}.`;
}

/**
 * A brief, temporary non-holiday announcement read from a file on disk, so it
 * can be added to (and removed from) the weekly email without a code change.
 */
export type Announcement = {
  /** HTML fragment; links and entities must already be escaped */
  html: string;
  /** optional plain-text version; derived from `html` when omitted */
  text?: string;
  /** first date (inclusive, `YYYY-MM-DD`) to include the announcement */
  start?: string;
  /** last date (inclusive, `YYYY-MM-DD`) to include the announcement */
  end?: string;
};

export const DEFAULT_ANNOUNCEMENT_PATH = '/etc/hebcal-shabbat-announcement.json';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Reads the optional announcement JSON file.
 *
 * @returns `undefined` if the file does not exist or `today` falls outside
 *   its `start`/`end` window
 * @throws if the file exists but is unreadable, not valid JSON, or malformed
 */
export function readAnnouncement(filename: string, today: Dayjs): Announcement | undefined {
  let raw: string;
  try {
    raw = fs.readFileSync(filename, 'utf-8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined;
    }
    throw err;
  }
  const obj = JSON.parse(raw) as Partial<Announcement>;
  if (typeof obj?.html !== 'string' || obj.html.trim() === '') {
    throw new Error(`${filename}: missing required "html" string`);
  }
  for (const key of ['text', 'start', 'end'] as const) {
    if (obj[key] !== undefined && typeof obj[key] !== 'string') {
      throw new Error(`${filename}: "${key}" must be a string`);
    }
  }
  for (const key of ['start', 'end'] as const) {
    if (obj[key] !== undefined && !ISO_DATE.test(obj[key])) {
      throw new Error(`${filename}: "${key}" must be YYYY-MM-DD`);
    }
  }
  const ymd = today.format('YYYY-MM-DD');
  if ((obj.start && ymd < obj.start) || (obj.end && ymd > obj.end)) {
    return undefined;
  }
  return obj as Announcement;
}

/** Renders an announcement as a `[text, html]` pair, styled apart from seasonal notes. */
function renderAnnouncement(announcement: Announcement): [string, string] {
  const text =
    (announcement.text ?? htmlToText(announcement.html, htmlToTextOptions)).trim() + '\n\n';
  const html =
    '<div style="font-size:14px;font-family:arial,helvetica,sans-serif;padding:8px;color:#31708f;background-color:#d9edf7;border-color:#bce8f1;border-radius:4px">\n' +
    announcement.html.trim() +
    `\n</div>\n${BLANK}\n`;
  return [text, html];
}

/**
 * Builds the seasonal greeting note in both plain-text and HTML form,
 * followed by the optional announcement.
 *
 * The date logic runs a single time; only the holiday URLs differ between
 * the two output formats, so each matching branch supplies a builder that
 * renders the note given the desired URL style.
 *
 * @returns a `[text, html]` pair, both empty strings when there is no note
 */
export function getSpecialNote(
  cfg: SpecialNoteConfig,
  today: Dayjs,
  announcement?: Announcement
): [string, string] {
  const [seasonalText, seasonalHtml] = getSeasonalNote(cfg, today);
  if (!announcement) {
    return [seasonalText, seasonalHtml];
  }
  const [text, html] = renderAnnouncement(announcement);
  return [seasonalText + text, seasonalHtml + html];
}

function getSeasonalNote(cfg: SpecialNoteConfig, today: Dayjs): [string, string] {
  const hd = new HDate(today.toDate());
  const yy = hd.getFullYear();
  const gy = today.year();
  const ctx: NoteContext = {
    cfg,
    mm: hd.getMonth(),
    dd: hd.getDate(),
    yy,
    purimMonth: HDate.isLeapYear(yy) ? months.ADAR_II : months.ADAR_I,
    shortLocation: cfg.location.getShortName(),
    makeUrl(holiday: string, isHTML: boolean): string {
      const il = cfg.location.getIsrael();
      return isHTML
        ? urlEncodeAndTrack(`https://www.hebcal.com/holidays/${holiday}-${gy}`, il)
        : `https://hebcal.com/h/${holiday}-${gy}${il ? '?i=on' : ''}`;
    },
  };

  const buildNote =
    noteRoshHashana(ctx) ??
    noteBetweenRhYk(ctx) ??
    noteSukkotPesach(ctx) ??
    notePurim(ctx) ??
    notePesach(ctx) ??
    noteChanukah(ctx);

  if (!buildNote) {
    return ['', ''];
  }

  const text = htmlToText(buildNote(false), htmlToTextOptions) + '\n\n';
  const html =
    '<div style="font-size:14px;font-family:arial,helvetica,sans-serif;padding:8px;color:#468847;background-color:#dff0d8;border-color:#d6e9c6;border-radius:4px">\n' +
    buildNote(true) +
    `\n</div>\n${BLANK}\n`;
  return [text, html];
}
