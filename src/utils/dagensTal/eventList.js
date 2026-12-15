// Parser for the Opera Cloud "Event List Detailed" report.
//
// Layout (verified on test-fixtures/event.PDF):
//   page chrome (property, print date/time, "Printed by", title)
//   date heading            "15th December 2026"
//   block header labels     Account Name | Bus Block/Cat Status | Business Block Name | Represented by | ... | Bus. Block | Room Nights
//   block values            (may wrap onto further lines)
//   event header labels     Property | Event | Event ID | Event Status | Event Time | Total Time | Doorcard | Function room | EXP | GTD | ACT | Setup
//   event rows              one anchor line per event + wrapped continuation lines (e.g. Doorcard "Frederiksberg" / "Parkering")
//   footer                  "Filter ... Page x of y" and the report filter text
//
// Columns are rebuilt from the header labels on every page. Text columns are
// matched on the header's left edge, EXP/GTD/ACT on their right edge.

import { groupLines, norm, isInteger, toInteger, buildColumns, assignColumn, joinWrapped } from './pdfText.js';
import { parseOperaLongDate, parseOperaShortDate, formatDanishDate } from './dates.js';

const BLOCK_LABELS = {
  'account name': 'accountName',
  'bus block/cat status': 'blockStatus',
  'business block name': 'businessBlockName',
  'represented by': 'representedBy',
  'cat/sal mgr.': 'salesManager',
  'bus. block': 'busBlockId',
  'room nights': 'roomNights',
};

const EVENT_LABELS = {
  property: 'property',
  event: 'name',
  'event id': 'eventId',
  'event status': 'status',
  'event time': 'eventTime',
  'total time': 'totalTime',
  doorcard: 'doorcard',
  'function room': 'functionRoom',
  exp: 'exp',
  gtd: 'gtd',
  act: 'act',
  setup: 'setup',
};
const EVENT_NUMERIC = new Set(['exp', 'gtd', 'act']);

const TIME_RANGE = /(\d{1,2})[:.](\d{2})\s*(AM|PM)?\s*-\s*(\d{1,2})[:.](\d{2})\s*(AM|PM)?/i;

function toMinutes(h, m, ampm) {
  let hour = Number(h);
  if (ampm) {
    const pm = ampm.toUpperCase() === 'PM';
    if (hour === 12) hour = pm ? 12 : 0;
    else if (pm) hour += 12;
  }
  return hour * 60 + Number(m);
}

export function parseTimeRange(text) {
  const match = TIME_RANGE.exec(String(text || ''));
  if (!match) return null;
  const start = toMinutes(match[1], match[2], match[3]);
  let end = toMinutes(match[4], match[5], match[6]);
  const overnight = end < start;
  if (overnight) end += 24 * 60;
  if (start >= 24 * 60) return null;
  return { start, end, overnight, raw: match[0] };
}

export function formatMinutes(min) {
  const m = ((min % (24 * 60)) + 24 * 60) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

const hasLabels = (line, labels) => {
  const words = new Set(line.items.map((i) => norm(i.str)));
  return labels.every((l) => words.has(l));
};

/** Splits a line's items into { columnKey: "text" } using the given columns. */
function cellsFor(line, columns, unplaced) {
  const cells = {};
  for (const item of line.items) {
    const key = assignColumn(item, columns);
    if (!key) {
      unplaced.push(item.str);
      continue;
    }
    cells[key] = cells[key] ? `${cells[key]} ${item.str}` : item.str;
  }
  return cells;
}

function isEventAnchor(cells) {
  return Boolean(
    (cells.eventTime && TIME_RANGE.test(cells.eventTime)) ||
    (cells.property && isInteger(cells.property)) ||
    (cells.eventId && /^\d{5,}$/.test(cells.eventId)),
  );
}

function mergeCellLines(cellLines) {
  const keys = new Set(cellLines.flatMap((c) => Object.keys(c)));
  const out = {};
  for (const key of keys) {
    out[key] = joinWrapped(cellLines.map((c) => c[key]).filter(Boolean));
  }
  return out;
}

function buildEvent(raw, index) {
  const cells = mergeCellLines(raw.cellLines);
  const time = parseTimeRange(cells.eventTime);
  const numberOrNull = (v) => (v !== undefined && isInteger(v) ? toInteger(v) : null);
  const event = {
    index,
    page: raw.page,
    property: cells.property || '',
    name: cells.name || '',
    eventId: cells.eventId || '',
    status: (cells.status || '').toUpperCase(),
    eventTime: cells.eventTime || '',
    time,
    totalTime: cells.totalTime || '',
    doorcard: cells.doorcard || '',
    functionRoom: cells.functionRoom || '',
    exp: numberOrNull(cells.exp),
    gtd: numberOrNull(cells.gtd),
    act: numberOrNull(cells.act),
    setup: cells.setup || '',
    warnings: [],
  };
  if (!event.eventTime) event.warnings.push('Event Time missing');
  else if (!time) event.warnings.push(`Event Time "${event.eventTime}" not recognised`);
  else if (time.overnight) event.warnings.push('Event Time crosses midnight');
  if (cells.exp !== undefined && event.exp === null) event.warnings.push(`EXP "${cells.exp}" is not a number`);
  if (!event.name) event.warnings.push('Event name missing');
  if (!event.functionRoom) event.warnings.push('No function room');
  if (!event.status) event.warnings.push('Event Status missing');
  return event;
}

export function parseEventList({ pages }) {
  const result = { ok: false, errors: [], warnings: [], dates: [], blocks: [], filterFrom: null, filterTo: null, pageCount: pages.length };
  const allText = pages.flatMap((p) => p.items.map((i) => i.str)).join(' ');

  if (!pages.some((p) => p.items.length > 0)) {
    result.errors.push('No text could be read from this PDF. It may be a scanned image — please export the report from Opera Cloud again as a PDF.');
    return result;
  }
  if (!/event list detailed/i.test(allText)) {
    result.errors.push('This does not look like an Event List Detailed report (the title "Event List Detailed" was not found). Check that the right file was uploaded.');
    return result;
  }

  const filter = /Date:\s*(\d{2}\.\d{2}\.\d{2})\s+To\s+(\d{2}\.\d{2}\.\d{2})/i.exec(allText);
  if (filter) {
    result.filterFrom = parseOperaShortDate(filter[1]);
    result.filterTo = parseOperaShortDate(filter[2]);
  }

  const blockByKey = new Map();
  const rawBlocks = [];
  const unplaced = [];
  let currentDate = null;
  let blockCols = null;
  let eventCols = null;
  let mode = 'none';
  let pendingBlockLines = [];
  let currentBlock = null;
  let lastRow = null;
  let unknownCount = 0;

  const finalizeBlock = (page) => {
    const cellLines = pendingBlockLines.map((l) => cellsFor(l, blockCols, unplaced));
    pendingBlockLines = [];
    const v = mergeCellLines(cellLines);
    const busBlockId = v.busBlockId && /^\d+$/.test(v.busBlockId) ? v.busBlockId : '';
    const key = busBlockId
      ? `${currentDate}|id:${busBlockId}`
      : `${currentDate}|${norm(v.accountName)}|${norm(v.businessBlockName)}`;
    if (blockByKey.has(key)) {
      currentBlock = blockByKey.get(key);
      if (!currentBlock.pages.includes(page)) currentBlock.pages.push(page);
      return;
    }
    currentBlock = {
      key,
      date: currentDate,
      accountName: v.accountName || '',
      blockStatus: v.blockStatus || '',
      businessBlockName: v.businessBlockName || '',
      representedBy: v.representedBy || '',
      busBlockId,
      pages: [page],
      rows: [],
      warnings: [],
    };
    if (!v.accountName && !v.businessBlockName) currentBlock.warnings.push('Account Name and Business Block Name could not be read');
    blockByKey.set(key, currentBlock);
    rawBlocks.push(currentBlock);
  };

  const ensureBlock = (page) => {
    if (currentBlock) return;
    unknownCount += 1;
    currentBlock = {
      key: `${currentDate}|unknown:${unknownCount}`,
      date: currentDate,
      accountName: '', blockStatus: '', businessBlockName: '', representedBy: '', busBlockId: '',
      pages: [page], rows: [],
      warnings: ['Event rows were found without a business block header — check which booking they belong to'],
    };
    rawBlocks.push(currentBlock);
  };

  const addRow = (cells, page) => {
    ensureBlock(page);
    lastRow = { page, cellLines: [cells] };
    currentBlock.rows.push(lastRow);
    if (!currentBlock.pages.includes(page)) currentBlock.pages.push(page);
  };

  for (const page of pages) {
    const lines = groupLines(page.items);
    const titleIdx = lines.findIndex((l) => /event list detailed/i.test(l.text));
    let footerIdx = lines.findIndex((l, i) => i > titleIdx && (
      (norm(l.items[0].str) === 'filter' && l.items[0].x < 80) || /rep_event_list_detailed/i.test(l.text)
    ));
    if (footerIdx === -1) footerIdx = lines.length;
    const body = lines.slice(titleIdx + 1, footerIdx);
    lastRow = null; // a wrapped row never continues across a page boundary

    for (const line of body) {
      const headingDate = parseOperaLongDate(line.text);
      if (headingDate) {
        if (mode === 'blockValues' && pendingBlockLines.length) finalizeBlock(page.page);
        const sameDateContinues = headingDate === currentDate && currentBlock && mode === 'events';
        if (headingDate !== currentDate) currentBlock = null;
        currentDate = headingDate;
        if (!result.dates.includes(headingDate)) result.dates.push(headingDate);
        // A repeated heading for the same date (new page) lets the current block continue.
        mode = sameDateContinues ? 'events' : 'none';
        lastRow = null;
        continue;
      }
      if (hasLabels(line, ['account name', 'business block name'])) {
        blockCols = buildColumns(line.items, BLOCK_LABELS);
        mode = 'blockValues';
        pendingBlockLines = [];
        lastRow = null;
        continue;
      }
      if (hasLabels(line, ['event time', 'function room'])) {
        if (mode === 'blockValues' && pendingBlockLines.length) finalizeBlock(page.page);
        eventCols = buildColumns(line.items, EVENT_LABELS, EVENT_NUMERIC);
        mode = 'events';
        lastRow = null;
        continue;
      }
      const accountCol = blockCols && blockCols.find((c) => c.key === 'accountName');
      const startsBlock = (l) => accountCol && !isInteger(l.items[0].str) && Math.abs(l.items[0].x - accountCol.x) <= 4;
      if (mode === 'none') {
        // After a date heading, a block may start without a repeated label row.
        if (startsBlock(line)) {
          mode = 'blockValues';
          pendingBlockLines = [line];
          currentBlock = null;
        } else {
          unplaced.push(line.text);
        }
        continue;
      }
      if (mode === 'blockValues') {
        // Report without a repeated event header: an event row ends the block values.
        const asEvent = eventCols ? cellsFor(line, eventCols, []) : null;
        if (asEvent && pendingBlockLines.length && isEventAnchor(asEvent) && asEvent.eventTime) {
          finalizeBlock(page.page);
          mode = 'events';
          addRow(asEvent, page.page);
        } else {
          pendingBlockLines.push(line);
        }
        continue;
      }
      if (mode === 'events') {
        const cells = cellsFor(line, eventCols, unplaced);
        if (isEventAnchor(cells)) {
          addRow(cells, page.page);
          continue;
        }
        // Non-numeric text at the Property/Account edge = new block without a repeated header.
        if (startsBlock(line)) {
          mode = 'blockValues';
          pendingBlockLines = [line];
          currentBlock = null;
          lastRow = null;
          continue;
        }
        if (lastRow) lastRow.cellLines.push(cells);
        else unplaced.push(line.text);
      }
    }
  }
  if (mode === 'blockValues' && pendingBlockLines.length) finalizeBlock(pages.length);

  // Undated blocks: only trust the report filter when it covers exactly one day.
  for (const block of rawBlocks) {
    if (block.date) continue;
    if (result.filterFrom && result.filterFrom === result.filterTo) {
      block.date = result.filterFrom;
      block.warnings.push('No date heading found — date taken from the single-day report filter');
      if (!result.dates.includes(block.date)) result.dates.push(block.date);
    } else {
      block.warnings.push('No event date heading found for this booking — it is not assigned to any date');
    }
  }

  result.blocks = rawBlocks.map((b, i) => ({
    id: `blk-${i + 1}`,
    key: b.key,
    date: b.date,
    accountName: b.accountName,
    blockStatus: b.blockStatus,
    businessBlockName: b.businessBlockName,
    representedBy: b.representedBy,
    busBlockId: b.busBlockId,
    pages: b.pages,
    warnings: b.warnings,
    events: b.rows.map((row, j) => buildEvent(row, j)),
  }));

  if (unplaced.length) {
    result.warnings.push(`${unplaced.length} text fragment(s) could not be placed in a column: ${unplaced.slice(0, 5).join(', ')}${unplaced.length > 5 ? ' …' : ''}`);
  }
  if (result.blocks.length === 0) {
    result.errors.push('No business blocks or events were found in the Event List.');
  }
  result.ok = result.errors.length === 0;
  return result;
}

/** Blocks for one date, with a clear error when that date is absent. */
export function blocksForDate(parsed, iso) {
  const matching = parsed.blocks.filter((b) => b.date === iso);
  const otherDates = [...new Set(parsed.blocks.filter((b) => b.date && b.date !== iso).map((b) => b.date))];
  const undated = parsed.blocks.filter((b) => !b.date).length;
  let error = null;
  if (matching.length === 0) {
    const found = parsed.dates.length ? parsed.dates.map(formatDanishDate).join(', ') : 'no readable date';
    error = `The Event List does not contain ${formatDanishDate(iso)}. Dates in the uploaded list: ${found}.`;
  }
  return { blocks: matching, error, otherDates, undated };
}
