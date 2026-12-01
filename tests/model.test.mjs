import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, equations, format, signed, parseDecimal as d, getPreset, newRow, InputError, UNIT } from '../src/model.mjs';

const row = (length, rest = {}) => newRow({ length, ...rest });
const bounds = r => [r.nominal, r.min, r.max].map(format);
const asymmetric = (length, lower, upper, rest = {}) => row(length, { kind: 'asymmetric', lower, upper, ...rest });

test('段差の手計算、対称偏差、単位', () => {
  const r = calculate(getPreset('stack').rows);
  assert.equal(r.unit, 'mm');
  assert.equal(UNIT, 'mm');
  assert.deepEqual(bounds(r), ['15', '14.88', '15.14']);
  assert.deepEqual([r.lowerDeviation, r.upperDeviation].map(signed), ['−0.12', '+0.14']);
  assert.deepEqual([r.parts[0].lower, r.parts[0].upper], [d('-.1'), d('.1')]);
  assert.equal(r.clearance, null);
});

test('穴と軸の手計算、減算で入れ替わる端点と代入式', () => {
  const { rows, mode } = getPreset('clearance');
  const r = calculate(rows, mode);
  assert.deepEqual(bounds(r), ['0', '−0.04', '0.12']);
  assert.equal(r.clearance, 'crossing');
  const shaft = r.parts[1];
  assert.deepEqual([shaft.physicalLow, shaft.physicalHigh, shaft.min, shaft.max].map(format), ['9.96', '10.06', '−10.06', '−9.96']);
  const text = equations(r);
  assert.ok(text.includes('下限 = (10 + 0.02) − (10 + 0.06)'));
  assert.ok(text.includes('上限 = (10 + 0.08) − (10 − 0.04)'));
  assert.ok(text.includes('10.02 − 10.06 = −0.04 mm'));
  const reversed = calculate([...rows].reverse(), mode);
  assert.deepEqual(bounds(reversed), bounds(r));
  assert.ok(equations(reversed).includes('基準 = −10 + 10 = 0 mm'));
});

test('十進数の相殺、最小刻み、空白、負のゼロ', () => {
  assert.deepEqual(bounds(calculate([row('.1'), row('.2'), row('.3', { sign: '-' })])), ['0', '0', '0']);
  assert.equal(d('　−.004 '), -4000n);
  assert.equal(d('+.000001'), 1n);
  assert.equal(format(d('-0.000000')), '0');
  assert.equal(d('12.'), d('12'));
});

test('両偏差が負、両偏差が等しい場合、基準が範囲外', () => {
  const r = calculate([asymmetric('2', '-.2', '-.1'), asymmetric('1', '+.04', '+.04', { sign: '-' })]);
  assert.deepEqual(bounds(r), ['1', '0.76', '0.86']);
  assert.deepEqual([r.lowerDeviation, r.upperDeviation].map(signed), ['−0.24', '−0.14']);
  assert.equal(r.parts[1].min, r.parts[1].max);
  assert.equal(calculate([row('1', { tolerance: '1' }), row('0')]).min, 0n);
});

test('許容桁数の境界、8 行の和も正確', () => {
  const largest = '999999999999.999999';
  const r = calculate(Array.from({ length: 8 }, () => row(largest, { tolerance: largest })));
  assert.deepEqual(bounds(r), ['7999999999999.999992', '0', '15999999999999.999984']);
  for (const raw of ['1000000000000', '0000000000001', '.0000001', '0.0000000']) assert.throws(() => d(raw), /桁/);
});

test('数値構文のエラーは丸めや部分読取りで回復しない', () => {
  for (const raw of ['', '  ', '.', '-.', '+', '--1', '+-1', '1.2.3', 'NaN', '0x10', '１２', '10mm', 1]) assert.throws(() => d(raw), InputError);
  for (const raw of ['1e3', '-1E-3']) assert.throws(() => d(raw), /指数/);
  for (const raw of ['1,000', '1,5', '1_000', '1 000', '1\u202f000']) assert.throws(() => d(raw), /桁区切り/);
});

test('物理下限、入力欄、演算、行数、用途の検証', () => {
  for (const [bad, field] of [[row('-1'), 'length'], [row('0', { tolerance: '.1' }), 'tolerance'],
    [row('3', { tolerance: '-.1' }), 'tolerance'], [asymmetric('1', '-2', '0'), 'lower'],
    [asymmetric('1', '.2', '.1'), 'upper'], [row('1', { sign: '*' }), 'sign'], [row('1', { kind: 'other' }), 'kind']]) {
    assert.throws(() => calculate([row('0'), bad]), e => e instanceof InputError && e.field === field && e.index === 1);
  }
  for (const size of [0, 1, 9]) assert.throws(() => calculate(Array.from({ length: size }, () => row('1'))), /2～8/);
  assert.throws(() => calculate([row('1'), row('2')], 'clearance'), /各 1 行/);
  assert.throws(() => calculate([row('1'), row('1', { sign: '-' }), row('1')], 'clearance'), /各 1 行/);
  assert.throws(() => calculate([row('1'), row('1')], 'unknown'), /用途/);
  assert.equal(calculate([row('2', { lower: 'unused' }), asymmetric('0', '0', '0', { tolerance: 'unused' })]).min, d('2'));
});

test('すきま 0 の両側、端点、一致、および一般モード', () => {
  const cases = [
    ['-.000002', '-.000001', 'negative'], ['-.000001', '0', 'negative-touch'],
    ['-.000001', '.000001', 'crossing'], ['0', '0', 'touch'],
    ['0', '.000001', 'touch-positive'], ['.000001', '.000002', 'positive']
  ];
  for (const [low, high, state] of cases) {
    const rows = [asymmetric('1', low, high), row('1', { sign: '-' })];
    const r = calculate(rows, 'clearance');
    assert.equal(r.clearance, state);
    assert.deepEqual([r.min, r.max], [d(low), d(high)]);
    assert.equal(calculate(rows).clearance, null);
  }
  assert.deepEqual(bounds(calculate([row('1'), row('3', { sign: '-' })])), ['−2', '−2', '−2']);
});

test('例の復元では新しい入力行を返す', () => {
  const example = getPreset('stack');
  example.rows[0].length = '99';
  assert.equal(getPreset('stack').rows[0].length, '10');
});
