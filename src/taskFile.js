const APP_PRODUCT_ID = '-//Sky Map Tasks//Task Sky Map//EN';
const HANDLE_KEY = 'last-task-file-handle';
const DB_NAME = 'sky-map-tasks';
const STORE_NAME = 'handles';

export function supportsFileSystemAccess() {
  return 'showOpenFilePicker' in window && 'showSaveFilePicker' in window;
}

export function createTask(input) {
  return {
    id: input.id || crypto.randomUUID(),
    title: input.title.trim(),
    description: input.description.trim(),
    link: input.link.trim(),
    priority: clampInteger(input.priority, 1, 999),
    impact: clampInteger(input.impact, 1, 999),
    createdAt: input.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    completed: Boolean(input.completed),
  };
}

export async function openTaskFile() {
  const [handle] = await window.showOpenFilePicker({
    multiple: false,
    types: [
      {
        description: 'iCalendar task file',
        accept: { 'text/calendar': ['.ics'] },
      },
    ],
  });
  await saveLastHandle(handle);
  return handle;
}

export async function chooseTaskFile() {
  const handle = await window.showSaveFilePicker({
    suggestedName: 'sky-map-tasks.ics',
    types: [
      {
        description: 'iCalendar task file',
        accept: { 'text/calendar': ['.ics'] },
      },
    ],
  });
  await saveLastHandle(handle);
  return handle;
}

export async function readTaskFile(handle) {
  const file = await handle.getFile();
  const text = await file.text();
  return parseTasksFromIcs(text);
}

export async function writeTaskFile(handle, tasks) {
  const writable = await handle.createWritable();
  await writable.write(serializeTasksToIcs(tasks));
  await writable.close();
}

export async function requestReadWritePermission(handle) {
  if (!handle) return false;
  if (!handle.queryPermission || !handle.requestPermission) return true;
  const options = { mode: 'readwrite' };
  if ((await handle.queryPermission(options)) === 'granted') return true;
  return (await handle.requestPermission(options)) === 'granted';
}

export async function loadLastHandle() {
  if (!supportsFileSystemAccess()) return null;
  return dbOperation('readonly', (store) => store.get(HANDLE_KEY));
}

export async function saveLastHandle(handle) {
  if (!supportsFileSystemAccess()) return;
  await dbOperation('readwrite', (store) => store.put(handle, HANDLE_KEY));
}

export function serializeTasksToIcs(tasks) {
  const now = formatDateTime(new Date());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${APP_PRODUCT_ID}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  tasks.forEach((task) => {
    lines.push(
      'BEGIN:VTODO',
      `UID:${escapeText(task.id)}`,
      `DTSTAMP:${now}`,
      `CREATED:${formatDateTime(new Date(task.createdAt))}`,
      `LAST-MODIFIED:${formatDateTime(new Date(task.updatedAt || task.createdAt))}`,
      `SUMMARY:${escapeText(task.title)}`,
      `DESCRIPTION:${escapeText(task.description || '')}`,
      `PRIORITY:${normalizeIcsPriority(task.priority)}`,
      `STATUS:${task.completed ? 'COMPLETED' : 'NEEDS-ACTION'}`,
      `X-SKYMAP-PRIORITY:${task.priority}`,
      `X-SKYMAP-IMPACT:${task.impact}`,
    );

    if (task.link) lines.push(`URL:${escapeText(task.link)}`);
    if (task.completed) lines.push(`COMPLETED:${now}`);

    lines.push('END:VTODO');
  });

  lines.push('END:VCALENDAR');
  return foldLines(lines).join('\r\n') + '\r\n';
}

export function parseTasksFromIcs(text) {
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  const blocks = unfolded.match(/BEGIN:VTODO[\s\S]*?END:VTODO/g) || [];

  return blocks.map((block) => {
    const fields = {};
    block.split(/\r?\n/).forEach((line) => {
      const separator = line.indexOf(':');
      if (separator === -1) return;
      const rawName = line.slice(0, separator).split(';')[0].toUpperCase();
      fields[rawName] = line.slice(separator + 1);
    });

    const fallbackPriority = denormalizeIcsPriority(fields.PRIORITY);
    return createTask({
      id: unescapeText(fields.UID || crypto.randomUUID()),
      title: unescapeText(fields.SUMMARY || 'Untitled task'),
      description: unescapeText(fields.DESCRIPTION || ''),
      link: unescapeText(fields.URL || ''),
      priority: fields['X-SKYMAP-PRIORITY'] || fallbackPriority,
      impact: fields['X-SKYMAP-IMPACT'] || 1,
      createdAt: parseIcsDate(fields.CREATED) || new Date().toISOString(),
      updatedAt: parseIcsDate(fields['LAST-MODIFIED']) || new Date().toISOString(),
      completed: fields.STATUS === 'COMPLETED',
    });
  });
}

function clampInteger(value, min, max) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return min;
  return Math.min(max, Math.max(min, parsed));
}

function normalizeIcsPriority(priority) {
  return Math.min(9, Math.max(1, Math.ceil((priority / 999) * 9)));
}

function denormalizeIcsPriority(priority) {
  const parsed = Number.parseInt(priority, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return 1;
  return Math.min(999, Math.max(1, Math.round((parsed / 9) * 999)));
}

function formatDateTime(value) {
  const date = Number.isNaN(value.getTime()) ? new Date() : value;
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function parseIcsDate(value) {
  if (!value) return null;
  const match = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  return new Date(Date.UTC(year, month - 1, day, hour, minute, second)).toISOString();
}

function escapeText(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function unescapeText(value) {
  return String(value)
    .replace(/\\n/g, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

function foldLines(lines) {
  return lines.flatMap((line) => {
    if (line.length <= 74) return [line];
    const folded = [];
    let rest = line;
    folded.push(rest.slice(0, 74));
    rest = rest.slice(74);
    while (rest.length) {
      folded.push(` ${rest.slice(0, 73)}`);
      rest = rest.slice(73);
    }
    return folded;
  });
}

function dbOperation(mode, operation) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction(STORE_NAME, mode);
      const store = transaction.objectStore(STORE_NAME);
      const result = operation(store);
      result.onsuccess = () => resolve(result.result);
      result.onerror = () => reject(result.error);
      transaction.oncomplete = () => db.close();
      transaction.onerror = () => {
        db.close();
        reject(transaction.error);
      };
    };
  });
}
