export const UNIT = 'mm';
export const MIN_ROWS = 2;
export const MAX_ROWS = 8;
const SCALE = 1000000n;

export class InputError extends Error {
  constructor(message, index = null, field = null) {
    super(message);
    this.name = 'InputError';
    this.index = index;
    this.field = field;
  }
}

export function parseDecimal(raw) {
  if (typeof raw !== 'string') throw new InputError('数値は十進文字列で入力してください。');
  const text = raw.trim().replaceAll('−', '-');
  if (!text) throw new InputError('数値を入力してください。');
  if (/[eE]/.test(text)) throw new InputError('指数表記は使えません。小数で入力してください。');
  if (/[,，、_'’\s]/u.test(text)) throw new InputError('カンマ、桁区切り、数値内の空白は使えません。小数点は「.」です。');
  const match = /^([+-]?)([0-9]*)(?:\.([0-9]*))?$/.exec(text);
  if (!match || (!match[2] && !match[3])) throw new InputError('半角数字と小数点で入力してください。符号は先頭に 1 つだけ付けられます。');
  const [, sign, integer, fraction = ''] = match;
  if (integer.length > 12) throw new InputError('整数部は先頭の 0 を含めて 12 桁までです。');
  if (fraction.length > 6) throw new InputError('小数部は 6 桁までです。丸めは行いません。');
  const value = BigInt(integer || '0') * SCALE + BigInt(fraction.padEnd(6, '0'));
  return sign === '-' ? -value : value;
}

export function format(value) {
  const absolute = value < 0n ? -value : value;
  const digits = (absolute % SCALE).toString().padStart(6, '0').replace(/0+$/, '');
  return `${value < 0n ? '−' : ''}${absolute / SCALE}${digits ? '.' + digits : ''}`;
}
export const signed = value => value > 0n ? '+' + format(value) : format(value);

export function newRow(overrides = {}) {
  return { name: '', sign: '+', length: '', kind: 'symmetric', tolerance: '0', lower: '0', upper: '0', ...overrides };
}

export function getPreset(key) {
  if (key === 'stack') return { mode: 'stack', rows: [
    newRow({ name: 'ベース厚', length: '10', tolerance: '.10' }),
    newRow({ name: 'スペーサ高さ', length: '5', kind: 'asymmetric', lower: '−.02', upper: '+.04' })
  ] };
  if (key === 'clearance') return { mode: 'clearance', rows: [
    newRow({ name: '穴径', length: '10', kind: 'asymmetric', lower: '+.02', upper: '+.08' }),
    newRow({ name: '軸径', sign: '-', length: '10', kind: 'asymmetric', lower: '−.04', upper: '+.06' })
  ] };
  throw new InputError('計算例を選んでください。');
}

function contribution(row, index) {
  const fail = (field, message) => { throw new InputError(message, index, field); };
  function read(key, label) {
    try { return parseDecimal(row[key]); }
    catch (error) {
      if (!(error instanceof InputError)) throw error;
      fail(key, `${label}：${error.message}`);
    }
  }
  if (row.sign !== '+' && row.sign !== '-') fail('sign', '加算または減算を選んでください。');
  const length = read('length', '基準長さ');
  if (length < 0n) fail('length', '基準長さは 0 mm 以上にしてください。');
  let lower, upper;
  if (row.kind === 'symmetric') {
    upper = read('tolerance', '公差の大きさ');
    if (upper < 0n) fail('tolerance', '対称公差の大きさは 0 mm 以上にしてください。');
    lower = -upper;
  } else if (row.kind === 'asymmetric') {
    lower = read('lower', '下側偏差');
    upper = read('upper', '上側偏差');
    if (lower > upper) fail('upper', '上側偏差は下側偏差以上にしてください。');
  } else fail('kind', '公差の形式を選んでください。');
  const physicalLow = length + lower;
  const physicalHigh = length + upper;
  if (physicalLow < 0n) fail(row.kind === 'symmetric' ? 'tolerance' : 'lower', '基準長さ＋下側偏差が負です。寸法の下限は 0 mm 以上にしてください。');
  const plus = row.sign === '+';
  return { name: row.name.trim(), sign: row.sign, length, lower, upper, physicalLow, physicalHigh,
    nominal: plus ? length : -length, min: plus ? physicalLow : -physicalHigh, max: plus ? physicalHigh : -physicalLow };
}

function clearanceState(min, max) {
  if (max < 0n) return 'negative';
  if (min > 0n) return 'positive';
  if (min === 0n && max === 0n) return 'touch';
  if (max === 0n) return 'negative-touch';
  if (min === 0n) return 'touch-positive';
  return 'crossing';
}

export function calculate(rows, mode = 'stack') {
  if (!Array.isArray(rows) || rows.length < MIN_ROWS || rows.length > MAX_ROWS) throw new InputError('寸法は 2～8 行で入力してください。');
  if (mode !== 'stack' && mode !== 'clearance') throw new InputError('計算の用途を選んでください。');
  const parts = rows.map(contribution);
  if (mode === 'clearance' && (parts.length !== 2 || parts[0].sign === parts[1].sign)) {
    throw new InputError('すきまは穴径（＋）と部品径（−）の各 1 行で計算します。他の式には「一般の寸法和」を選んでください。');
  }
  let nominal = 0n, min = 0n, max = 0n;
  for (const part of parts) {
    nominal += part.nominal;
    min += part.min;
    max += part.max;
  }
  return { unit: UNIT, mode, parts, nominal, min, max, lowerDeviation: min - nominal, upperDeviation: max - nominal,
    clearance: mode === 'clearance' ? clearanceState(min, max) : null };
}

function expression(parts, term) {
  return parts.map((part, i) => {
    const prefix = i === 0 ? (part.sign === '-' ? '−' : '') : (part.sign === '-' ? ' − ' : ' + ');
    return prefix + term(part);
  }).join('');
}

export function equations(result) {
  const { parts, nominal, min, max } = result;
  function endpoint(label, low, total) {
    const pickLow = part => (part.sign === '+') === low;
    const expanded = expression(parts, part => {
      const deviation = pickLow(part) ? part.lower : part.upper;
      const adjustment = deviation < 0n ? `− ${format(-deviation)}` : `+ ${format(deviation)}`;
      return `(${format(part.length)} ${adjustment})`;
    });
    const dimensions = expression(parts, part => format(pickLow(part) ? part.physicalLow : part.physicalHigh));
    return `${label} = ${expanded}\n     = ${dimensions} = ${format(total)} mm`;
  }
  return [`式中の寸法・偏差の単位は mm`, `基準 = ${expression(parts, part => format(part.length))} = ${format(nominal)} mm`,
    endpoint('下限', true, min), endpoint('上限', false, max),
    `下限の偏差 = ${format(min)} − (${format(nominal)}) = ${signed(min - nominal)} mm`,
    `上限の偏差 = ${format(max)} − (${format(nominal)}) = ${signed(max - nominal)} mm`].join('\n\n');
}
