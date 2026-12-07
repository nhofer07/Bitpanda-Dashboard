import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h, Fragment } from 'react';
import { tableRecords, tablePreview } from '../src/components/tableRecords.js';

test('record labels and totals preserve column alignment after colspan and fragments', () => {
  const action = () => {};
  const model = tableRecords([
    h('thead', null, h('tr', null, ...['Datum', 'Asset', 'Gebühr', 'Gesamt', 'Quelle'].map(label => h('th', { key: label }, label)))),
    h('tbody', null, h(Fragment, null, h('tr', { key: 'sale', onClick: action }, h('td', null, '26.10.2026'), h('td', null, h('button', { onClick: action }, 'Bitcoin')), h('td', null, '2,00 €'), h('td', null, '3,00 €'), h('td', null, 'Beleg-123')))),
    h('tfoot', null, h('tr', null, h('td', { colSpan: 3 }, 'Summe'), h('td', null, '3,00 €'), h('td', null)))
  ]);
  assert.equal(model.identity, 1);
  assert.equal(model.value, 3);
  assert.equal(model.rows.length, 1);
  assert.equal(model.rows[0].cells[4].label, 'Quelle');
  assert.equal(model.rows[0].cells[4].content, 'Beleg-123');
  assert.equal(model.rows[0].cells[1].content.props.onClick, action);
  assert.equal(model.rows[0].onClick, action);
  assert.equal(model.totals[0].cells[1].label, 'Gesamt');
  assert.equal(model.totals[0].cells[1].content, '3,00 €');
});
test('zero values and every detail field remain available without a preferred summary amount', () => {
  const model = tableRecords([
    h('thead', null, h('tr', null, h('th', null, 'Jahr'), h('th', null, 'Buchungen'), h('th', null, 'Hinweise'))),
    h('tbody', null, h('tr', null, h('td', null, 2026), h('td', null, 0), h('td', null, 'Keine Buchungen')))
  ]);
  assert.equal(model.value, -1);
  assert.deepEqual(model.rows[0].cells.map(cell => cell.content), [2026, 0, 'Keine Buchungen']);
});

test('cashflow records expose their amount directly, including zero', () => {
  const model = tableRecords([
    h('thead', null, h('tr', null, ...['Datum', 'Kategorie', 'Betrag', 'Gebühr'].map(label => h('th', {key:label}, label)))),
    h('tbody', null, h('tr', null, h('td', null, '26.10.2026'), h('td', null, 'Transfer'), h('td', null, '−78,90 €'), h('td', null, '0,00 €')))
  ]);
  assert.equal(model.value,2);
  assert.equal(model.rows[0].cells[model.value].content,'−78,90 €');
});


test('booking preview limits body rows across fragments and sections while preserving full totals', () => {
  const makeRow = index => h('tr', { key: `booking-${index}` }, h('td', null, `Booking ${index}`), h('td', null, index));
  const children = [
    h('thead', null, h('tr', null, h('th', null, 'Asset'), h('th', null, 'Gesamt'))),
    h('tbody', null, h(Fragment, null, Array.from({ length: 8 }, (_, i) => makeRow(i)))),
    h('tbody', null, Array.from({ length: 7 }, (_, i) => makeRow(i + 8))),
    h('tfoot', null, h('tr', null, h('td', null, 'Summe aller Buchungen'), h('td', null, 105)))
  ];
  const preview = tableRecords(tablePreview(children, 10));
  assert.equal(preview.rows.length, 10);
  assert.deepEqual(preview.rows.map(row => row.key), Array.from({ length: 10 }, (_, i) => `booking-${i}`));
  assert.deepEqual(preview.headers, tableRecords(children).headers);
  assert.equal(preview.totals[0].cells[1].content, 105);
  assert.equal(tableRecords(tablePreview(children, 0)).rows.length, 15);
});
