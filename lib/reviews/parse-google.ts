// ─── Paste from Google ──────────────────────────────────────────────────────
//
// Best-effort reading of one review copied from Google (Maps, Search or the
// Business Profile dashboard) into the /admin/reviews form. Staff check every
// field before saving, so this guesses rather than refusing: anything it can't
// find is left empty and listed in `warnings`.
//
// What a copied review usually looks like (Maps):
//
//   Jane Doe
//   Local Guide · 45 reviews · 120 photos
//   2 months ago  NEW
//   Great banners, ready the same day.
//   Like  Share
//   Response from the owner 2 months ago
//   Thanks Jane!
//
// Google draws the stars as images, so a plain copy rarely includes the rating;
// it is read when the text has one ("★★★★★", "5 stars", "4/5", "Rated 4.0 out of 5").
// Pure: no I/O, `now` is passed in so relative dates are testable.

export type ParsedGoogleReview = {
  reviewerName: string | null;
  /** 1–5, or null when the paste had no rating. */
  rating: number | null;
  reviewText: string;
  /** YYYY-MM-DD */
  reviewDate: string | null;
  /** true when worked out from "2 months ago" and the like. */
  reviewDateApproximate: boolean;
  /** The date as written, e.g. "2 months ago". */
  reviewDateText: string | null;
  ownerResponse: string | null;
  ownerResponseDate: string | null;
  isLocalGuide: boolean;
  reviewerReviewCount: number | null;
  reviewerPhotoUrl: string | null;
  reviewerUrl: string | null;
  reviewUrl: string | null;
  warnings: string[];
};

type ParsedDate = { date: string; approximate: boolean; text: string };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// Buttons and labels that come along with a copy and are never review text.
const UI_LINE =
  /^(?:more|less|like|likes?\s*\(?\d+\)?|share|helpful(?:\s*\(?\d+\)?)?|report(?: review)?|flag as inappropriate|reply|edit|delete|new|read more|see more|show more|show less|translate(?: review)?|hide original|see original|show original|(?:translated by google|google translated).*|photo \d+ of \d+|\d+ photos?|\d+ likes?|more options|actions|review photos?|visited in \w+(?: \d{4})?|price assessment|👍\s*\d*|…|\.{3}|[·•|]+)$/i;

const OWNER_MARKER =
  /^(?:response from (?:the )?owner|owner(?:'s)? response|reply from (?:the )?owner|your (?:reply|response))\b[\s·•:,-]*(.*)$/i;
const OWNER_NAME_MARKER = /^.+\((?:owner|business owner)\)[\s·•:,-]*(.*)$/i;

const REVIEWER_META = /^local guide\b|\blocal guide\s*(?:[·•|]|$)|^\d[\d,]*\s+reviews?\b|[·•|]\s*\d[\d,]*\s+reviews?\b/i;

/** Normalize one line: odd spaces, direction marks, repeated whitespace. */
function clean(line: string): string {
  return line
    .replace(/[​-‏‪-‮⁦-⁩﻿]/g, "")
    .replace(/[   \t]/g, " ")
    .replace(/ {2,}/g, " ")
    .trim();
}

function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function utcDay(y: number, m: number, d: number): Date | null {
  const date = new Date(Date.UTC(y, m, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m && date.getUTCDate() === d ? date : null;
}

const NUMBER_WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };

/**
 * Reads a date the way Google writes one: "2 months ago", "a year ago",
 * "yesterday", "Edited 3 weeks ago", "March 3, 2024", "3/14/2024", "2024-03-14".
 * Returns null unless the whole string is a date (a trailing "NEW" or
 * "on Google" is allowed).
 */
export function parseReviewDate(input: string, now: Date = new Date()): ParsedDate | null {
  const text = clean(input)
    .replace(/^(?:edited|posted|reviewed|updated)\s+/i, "")
    .replace(/(?:\s*[·•|,-]?\s*(?:new|on google|edited))+$/i, "")
    .trim();
  if (!text) return null;
  const lower = text.toLowerCase();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  if (lower === "just now" || lower === "today" || lower === "a moment ago") return { date: iso(today), approximate: false, text };
  if (lower === "yesterday") {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - 1);
    return { date: iso(d), approximate: false, text };
  }

  const rel = lower.match(/^(a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago$/);
  if (rel) {
    const n = NUMBER_WORDS[rel[1]] ?? Number(rel[1]);
    const unit = rel[2];
    const d = new Date(today);
    if (unit === "day") d.setUTCDate(d.getUTCDate() - n);
    else if (unit === "week") d.setUTCDate(d.getUTCDate() - 7 * n);
    else if (unit === "month") {
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() - n);
      const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      d.setUTCDate(Math.min(today.getUTCDate(), lastDay));
    } else if (unit === "year") {
      d.setUTCDate(1);
      d.setUTCFullYear(d.getUTCFullYear() - n);
      const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      d.setUTCDate(Math.min(today.getUTCDate(), lastDay));
    }
    // seconds, minutes and hours: today.
    return { date: iso(d), approximate: unit === "week" || unit === "month" || unit === "year", text };
  }

  let m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) {
    const d = utcDay(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return d ? { date: iso(d), approximate: false, text } : null;
  }

  m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (m) {
    const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = utcDay(year, Number(m[1]) - 1, Number(m[2]));
    return d ? { date: iso(d), approximate: false, text } : null;
  }

  const monthIndex = (name: string) => {
    const i = MONTHS.indexOf(name.slice(0, 3).toLowerCase());
    return i >= 0 && /^[a-z]+\.?$/i.test(name) ? i : -1;
  };

  // March 3, 2024 · Mar. 3 2024
  m = text.match(/^([A-Za-z]+\.?)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/);
  if (m && monthIndex(m[1]) >= 0) {
    const d = utcDay(Number(m[3]), monthIndex(m[1]), Number(m[2]));
    return d ? { date: iso(d), approximate: false, text } : null;
  }
  // 3 March 2024
  m = text.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+\.?),?\s+(\d{4})$/);
  if (m && monthIndex(m[2]) >= 0) {
    const d = utcDay(Number(m[3]), monthIndex(m[2]), Number(m[1]));
    return d ? { date: iso(d), approximate: false, text } : null;
  }
  // March 2024
  m = text.match(/^([A-Za-z]+\.?),?\s+(\d{4})$/);
  if (m && monthIndex(m[1]) >= 0) {
    const d = utcDay(Number(m[2]), monthIndex(m[1]), 1);
    return d ? { date: iso(d), approximate: true, text } : null;
  }
  return null;
}

/** A rating at the start of a line, and what follows it ("★★★★★ 2 months ago"). */
export function readRating(input: string): { rating: number; rest: string } | null {
  const line = clean(input);
  let m = line.match(/^([★⭐]{1,5})\s*([☆✩✰]*)\s*(.*)$/u);
  if (m) {
    const filled = [...m[1]].length;
    return filled >= 1 && filled <= 5 ? { rating: filled, rest: m[3].trim() } : null;
  }
  m = line.match(/^(?:rated\s*:?\s*)?(\d(?:\.\d)?)\s*(?:\/\s*5|out of 5)(?:\s*stars?)?[\s·•,]*(.*)$/i)
    ?? line.match(/^(?:rated\s*:?\s*)?(\d(?:\.\d)?)\s*stars?\b[\s·•,]*(.*)$/i);
  if (m) {
    const n = Math.round(Number(m[1]));
    return n >= 1 && n <= 5 ? { rating: n, rest: m[2].trim() } : null;
  }
  return null;
}

/** Reviewer line: "Local Guide · 45 reviews · 120 photos" or "3 reviews". */
function readMeta(line: string): { localGuide: boolean; count: number | null; before: string } | null {
  if (!REVIEWER_META.test(line)) return null;
  const localGuide = /local guide/i.test(line);
  const count = line.match(/(\d[\d,]*)\s+reviews?\b/i);
  // Anything before "Local Guide" / the count is the name, when copied as one line.
  const cut = line.search(/local guide|\d[\d,]*\s+reviews?\b/i);
  const before = cut > 0 ? line.slice(0, cut).replace(/[\s·•|,-]+$/, "").trim() : "";
  return { localGuide, count: count ? Number(count[1].replace(/,/g, "")) : null, before };
}

const URL_RE = /https?:\/\/[^\s<>"')]+/gi;

function joinParagraphs(lines: string[]): string {
  const out: string[] = [];
  for (const line of lines) {
    if (!line) {
      if (out.length && out[out.length - 1] !== "") out.push("");
    } else out.push(line);
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.join("\n");
}

/** Drops a trailing "… More" (a review copied before it was expanded). */
function stripMore(text: string): { text: string; cut: boolean } {
  const m = text.match(/^([\s\S]*?)\s*(?:…|\.{3})\s*more$/i);
  return m ? { text: m[1].trim(), cut: true } : { text, cut: false };
}

export function parseGoogleReview(input: string, now: Date = new Date()): ParsedGoogleReview {
  const result: ParsedGoogleReview = {
    reviewerName: null,
    rating: null,
    reviewText: "",
    reviewDate: null,
    reviewDateApproximate: false,
    reviewDateText: null,
    ownerResponse: null,
    ownerResponseDate: null,
    isLocalGuide: false,
    reviewerReviewCount: null,
    reviewerPhotoUrl: null,
    reviewerUrl: null,
    reviewUrl: null,
    warnings: [],
  };

  // Links: photo (googleusercontent), reviewer profile (/maps/contrib/), anything else Google is the review link.
  for (const url of String(input ?? "").match(URL_RE) ?? []) {
    const u = url.replace(/[.,;]+$/, "");
    if (/googleusercontent\.com|ggpht\.com/i.test(u)) result.reviewerPhotoUrl ??= u;
    else if (/\/maps\/contrib\//i.test(u)) result.reviewerUrl ??= u;
    else if (/google\.[a-z.]+\/|goo\.gl\//i.test(u)) result.reviewUrl ??= u;
  }

  const lines = String(input ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => clean(line.replace(URL_RE, "")));
  if (!lines.some(Boolean)) {
    result.warnings.push("Nothing to read. Paste the review text from Google.");
    return result;
  }

  // ── Owner response: everything after the marker.
  let markerAt = -1;
  let markerRest = "";
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(OWNER_MARKER) ?? (i > 0 ? lines[i].match(OWNER_NAME_MARKER) : null);
    if (m) {
      markerAt = i;
      markerRest = m[1] ?? "";
      break;
    }
  }
  const head = markerAt >= 0 ? lines.slice(0, markerAt) : lines;
  const tail = markerAt >= 0 ? lines.slice(markerAt + 1) : [];

  // ── Reviewer header: name, meta, rating, date.
  let nameAt = -1;
  let metaAt = -1;
  let dateAt = -1;
  let i = 0;
  for (; i < head.length; i++) {
    const line = head[i];
    if (!line || UI_LINE.test(line)) continue;

    const meta = readMeta(line);
    if (meta && metaAt < 0 && dateAt < 0) {
      metaAt = i;
      result.isLocalGuide = meta.localGuide;
      result.reviewerReviewCount = meta.count;
      if (meta.before && nameAt < 0) {
        result.reviewerName = meta.before;
        nameAt = i;
      }
      continue;
    }

    // Stars on their own, or stars then the date ("★★★★★ 2 months ago").
    const rated = result.rating === null ? readRating(line) : null;
    const ratedDate = rated?.rest ? parseReviewDate(rated.rest, now) : null;
    if (rated && (!rated.rest || ratedDate)) {
      result.rating = rated.rating;
      if (!ratedDate) continue;
      dateAt = i;
      result.reviewDate = ratedDate.date;
      result.reviewDateApproximate = ratedDate.approximate;
      result.reviewDateText = ratedDate.text;
      i++;
      break;
    }

    const d = parseReviewDate(line, now);
    if (d) {
      dateAt = i;
      result.reviewDate = d.date;
      result.reviewDateApproximate = d.approximate;
      result.reviewDateText = d.text;
      i++;
      break;
    }

    if (nameAt < 0 && metaAt < 0) {
      result.reviewerName = line.replace(/^(?:photo of|profile photo of)\s+/i, "");
      nameAt = i;
      continue;
    }
    // A text line after the header without a date: the body starts here.
    break;
  }

  // ── Body: from the line after the header up to the owner response.
  let body = head.slice(i);
  // Some layouts put the stars on their own line just after the date.
  const firstBody = body.findIndex(Boolean);
  if (firstBody >= 0 && result.rating === null) {
    const rated = readRating(body[firstBody]);
    if (rated && !rated.rest) {
      result.rating = rated.rating;
      body = body.slice(firstBody + 1);
    }
  }
  // A second reviewer line means a second review was pasted: keep the first.
  const nextMeta = body.findIndex((line) => line.length <= 80 && readMeta(line) !== null);
  if (nextMeta >= 0) {
    let cutAt = nextMeta;
    while (cutAt > 0 && !body[cutAt - 1]) cutAt--;
    if (cutAt > 0 && !readMeta(body[nextMeta])?.before) cutAt--; // the name line above it
    body = body.slice(0, cutAt);
    result.warnings.push("This looks like more than one review. Only the first was read; paste the others one at a time.");
  }
  const bodyText = stripMore(joinParagraphs(body.filter((line) => !UI_LINE.test(line))));
  result.reviewText = bodyText.text;
  if (bodyText.cut) result.warnings.push("The review text looks cut off (\"More\"). Expand it on Google and paste again.");

  // ── Owner response.
  if (markerAt >= 0) {
    let rest = tail;
    const inline = parseReviewDate(markerRest, now);
    if (inline) result.ownerResponseDate = inline.date;
    else {
      if (markerRest && !UI_LINE.test(markerRest)) rest = [markerRest, ...rest];
      const first = rest.findIndex(Boolean);
      const d = first >= 0 ? parseReviewDate(rest[first], now) : null;
      if (d) {
        result.ownerResponseDate = d.date;
        rest = rest.slice(first + 1);
      }
    }
    const response = stripMore(joinParagraphs(rest.filter((line) => !UI_LINE.test(line))));
    result.ownerResponse = response.text || null;
    if (response.cut) result.warnings.push("The owner response looks cut off (\"More\").");
  }

  if (!result.reviewerName) result.warnings.push("No reviewer name found.");
  if (result.rating === null) result.warnings.push("No star rating in the pasted text. Set the stars by hand.");
  if (!result.reviewDate) result.warnings.push("No review date found.");
  else if (result.reviewDateApproximate) result.warnings.push(`The date is approximate (Google said "${result.reviewDateText}").`);
  if (!result.reviewText) result.warnings.push("No review text found. That's fine for a stars-only review.");
  return result;
}
