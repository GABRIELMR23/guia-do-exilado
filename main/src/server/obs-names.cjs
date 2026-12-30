'use strict';
// The player's account name never reaches the stream: it is hidden in the event itself, so every window and screen is covered.

// Only what a person reads: class names, addresses and drawings stay as they are.
const READABLE = /"(textContent|value|text|title|placeholder|aria-label)":("(?:[^"\\]|\\.)*")/g;

const accountNames = (cfg) =>
  [cfg?.price?.accountName, cfg?.castles?.account].map((v) => (typeof v === 'string' ? v.trim() : '')).filter((v, i, all) => v.length > 2 && all.indexOf(v) === i);

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function hideNames(json, names) {
  const low = json.toLowerCase();
  if (!names.some((n) => low.includes(JSON.stringify(n.toLowerCase()).slice(1, -1)))) return json;
  // The longest first: "Name#1234" before "Name".
  const list = [...names].sort((a, b) => b.length - a.length).map(escapeRegExp).join('|');
  const rx = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${list})(?![\\p{L}\\p{N}_])`, 'giu');
  return json.replace(READABLE, (_all, key, text) => `"${key}":${JSON.stringify(JSON.parse(text).replace(rx, (m) => '*'.repeat(m.length)))}`);
}

module.exports = { accountNames, hideNames };
