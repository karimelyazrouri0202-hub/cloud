/**
 * The code the admin pastes in their Google Sheet (Extensions → Apps Script) and publishes as a web app.
 * It receives orders from lib/integrations.ts and adds each one as a row, under the column names of row 1.
 *
 * Request:  { secret, columns, required, rtl, id, values, again }  (without `values`: checks the connection only)
 * Reply:    { ok: true, url, tab, missing } | { ok: true, duplicate: true } | { ok: false, error }
 *
 * - An order already written is skipped, so a lost answer never becomes a second call to the customer.
 * - Only the order's own columns are written: the admin can add columns, formulas and checkboxes.
 * - Texts go in plain-text cells, so phone numbers keep all their digits.
 */
export function sheetScript(secret: string): string {
  return `/**
 * ربط المتجر مع جوجل شيت: كل طلب يُضاف كسطر جديد في هذا الملف.
 * الصق الكود كما هو، بدون تعديل.
 * @OnlyCurrentDoc
 */
const SECRET = '${secret}';

function doGet() {
  return ContentService.createTextOutput('الربط يعمل. انسخ رابط هذه الصفحة والصقه في لوحة تحكم متجرك.');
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
  const memory = PropertiesService.getScriptProperties();
  const done = JSON.parse(memory.getProperty('orders') || '[]');
  if (data.values && done.includes(data.id) && !data.again) return { ok: true, duplicate: true };

  const file = SpreadsheetApp.getActiveSpreadsheet();
  const { tab, names } = findTab(file, data);
  if (!tab) return { ok: false, error: 'columns' };
  if (data.values) {
    addRow(tab, names, data);
    memory.setProperty('orders', JSON.stringify(done.concat(data.id).slice(-400)));
  }
  return { ok: true, url: file.getUrl(), tab: tab.getName(), missing: data.columns.filter((name) => !names.includes(name)) };
}

function findTab(file, data) {
  const tabs = file.getSheets().filter((tab) => tab.getType() == SpreadsheetApp.SheetType.GRID);
  for (const tab of tabs) {
    const width = tab.getLastColumn();
    const names = width ? tab.getRange(1, 1, 1, width).getDisplayValues()[0].map((name) => name.trim().toLowerCase()) : [];
    if (data.required.every((name) => names.includes(name))) return { tab, names };
  }
  const tab = tabs.find((empty) => empty.getLastRow() === 0);
  if (!tab) return {};
  tab.getRange(1, 1, 1, data.columns.length).setNumberFormat('@').setValues([data.columns]).setFontWeight('bold');
  tab.setColumnWidths(1, data.columns.length, 140);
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
