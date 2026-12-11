/** The script's own texts, in the panel's language: what the file does, and the page shown when its link is opened. */
export type SheetScriptTexts = { about: string; paste: string; works: string };

/**
 * The code the admin pastes in their Google Sheet (Extensions → Apps Script) and publishes as a web app.
 * It receives orders from lib/integrations.ts and adds each one as a row, under the column names of row 1.
 *
 * Request:  { secret, columns, titles, required, rtl, strict, id, values, again }  (without `values`: checks the connection)
 *           { secret, read: true }: the tabs of the file and the names in their row 1, changing nothing
 * Reply:    { ok: true, version, url, tab, missing } | { ok: true, duplicate: true } | { ok: true, version, url, tabs }
 *           | { ok: false, error: 'columns', version, url, tabs } (no tab has the `required` columns, and none can get them)
 *           | { ok: false, error }
 *
 * The orders tab is the first one whose row 1 has all the `required` names (compared in lower case), else the first
 * empty tab, where the `titles` are written. With `strict` (columns the admin set to match a platform's tab), an empty
 * tab is used only in a file without any column names: if the platform's tab lost one, the order waits in the store
 * with the missing names instead of going to another tab. Version 2 added `read`, `titles`, `strict` and `tabs`: the
 * store still works with the code of version 1 pasted in older files.
 *
 * - An order already written is skipped, so a lost answer never becomes a second call to the customer.
 * - Only the order's own columns are written: the admin can add columns, formulas and checkboxes.
 * - Texts go in plain-text cells, so phone numbers keep all their digits.
 */
export function sheetScript(secret: string, texts: SheetScriptTexts): string {
  return `/**
 * ${texts.about}
 * ${texts.paste}
 * @OnlyCurrentDoc
 */
const SECRET = '${secret}';
const VERSION = 2;

function doGet() {
  return ContentService.createTextOutput(${JSON.stringify(texts.works)});
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const data = JSON.parse(e.postData.contents);
    if (data.secret !== SECRET) return reply({ ok: false, error: 'secret' });
    lock.waitLock(20000);
    return reply(receive(data));
  } catch (error) {
    return reply({ ok: false, error: String(error) });
  } finally {
    lock.releaseLock();
  }
}

function receive(data) {
  const file = SpreadsheetApp.getActiveSpreadsheet();
  if (data.read) return { ok: true, version: VERSION, url: file.getUrl(), tabs: tabsOf(file) };
  const memory = PropertiesService.getScriptProperties();
  const done = JSON.parse(memory.getProperty('orders') || '[]');
  if (data.values && done.includes(data.id) && !data.again) return { ok: true, duplicate: true };

  const { tab, names } = findTab(file, data);
  if (!tab) return { ok: false, error: 'columns', version: VERSION, url: file.getUrl(), tabs: tabsOf(file) };
  if (data.values) {
    addRow(tab, names, data);
    memory.setProperty('orders', JSON.stringify(done.concat(data.id).slice(-400)));
  }
  const missing = data.columns.filter((name) => !names.includes(name));
  return { ok: true, version: VERSION, url: file.getUrl(), tab: tab.getName(), missing };
}

function grids(file) {
  return file.getSheets().filter((tab) => tab.getType() == SpreadsheetApp.SheetType.GRID);
}

function header(tab) {
  const width = tab.getLastColumn();
  return width ? tab.getRange(1, 1, 1, width).getDisplayValues()[0].map((name) => name.trim()) : [];
}

function tabsOf(file) {
  return grids(file).slice(0, 20).map((tab) => ({ name: tab.getName(), columns: header(tab).filter(String).slice(0, 100) }));
}

function findTab(file, data) {
  const tabs = grids(file);
  for (const tab of tabs) {
    const names = header(tab).map((name) => name.toLowerCase());
    if (data.required.every((name) => names.includes(name))) return { tab, names };
  }
  if (data.strict && tabs.some((tab) => header(tab).some(String))) return {};
  const tab = tabs.find((empty) => empty.getLastRow() === 0);
  if (!tab) return {};
  const titles = data.titles && data.titles.length === data.columns.length ? data.titles : data.columns;
  tab.getRange(1, 1, 1, titles.length).setNumberFormat('@').setValues([titles]).setFontWeight('bold');
  tab.setColumnWidths(1, titles.length, 140);
  tab.setFrozenRows(1);
  if (data.rtl) tab.setRightToLeft(true);
  return { tab, names: data.columns };
}

function addRow(tab, names, data) {
  const filled = tab.getRange(1, names.indexOf(data.required[0]) + 1, tab.getLastRow(), 1).getDisplayValues();
  let row = filled.length;
  while (row > 1 && !filled[row - 1][0]) row--;
  row++;
  if (row > tab.getMaxRows()) tab.insertRowsAfter(tab.getMaxRows(), 100);
  names.forEach((name, i) => {
    const value = data.values[data.columns.indexOf(name)];
    if (value === undefined || value === '') return;
    const cell = tab.getRange(row, i + 1);
    if (typeof value === 'string') cell.setNumberFormat('@');
    cell.setValue(value);
  });
  SpreadsheetApp.flush();
}

function reply(result) {
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}
`;
}
