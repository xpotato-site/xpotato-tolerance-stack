export function start(model) {
  const { calculate, getPreset, newRow, format, signed, equations, MIN_ROWS, MAX_ROWS, UNIT } = model;
  const id = key => document.getElementById(key);
  const area = id('rows');
  const preset = id('preset');
  const mode = id('mode');
  const letter = index => String.fromCharCode(65 + index);
  let rows = [];

  function element(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function configureCard(card, row) {
    const clearance = mode.value === 'clearance';
    card.querySelector('.row-role').textContent = clearance ? (row.sign === '+' ? '穴径（＋）' : '部品径（−）') : '線形寸法';
    for (const label of card.querySelectorAll('[data-part]')) {
      label.hidden = label.dataset.part !== row.kind;
      label.querySelector('input').disabled = label.hidden;
    }
  }

  function renderRows(focusIndex) {
    const fragment = document.createDocumentFragment();
    rows.forEach((row, index) => {
      const n = index + 1;
      const card = id('row-template').content.firstElementChild.cloneNode(true);
      card.dataset.index = String(index);
      card.querySelector('legend').textContent = `寸法 ${n}`;
      card.querySelector('.row-letter').textContent = letter(index);
      const remove = card.querySelector('.remove');
      remove.id = `remove-${n}`;
      remove.disabled = rows.length <= MIN_ROWS;
      remove.setAttribute('aria-label', `寸法 ${n} を削除`);
      card.querySelector('.row-error').id = `error-${n}`;
      for (const field of card.querySelectorAll('[data-key]')) {
        const key = field.dataset.key;
        field.id = `${key === 'kind' ? 'tolerance-kind' : key}-${n}`;
        field.closest('label').htmlFor = field.id;
        field.value = row[key];
      }
      configureCard(card, row);
      fragment.append(card);
    });
    area.replaceChildren(fragment);
    id('add-row').disabled = rows.length >= MAX_ROWS;
    id('row-count').textContent = `${rows.length} / ${MAX_ROWS} 行`;
    refresh();
    if (focusIndex !== undefined) id(`name-${focusIndex + 1}`).focus();
  }

  const mm = value => `${format(value)} ${UNIT}`;
  const pair = (a, b, formatter = format) => `${formatter(a)} ～ ${formatter(b)} ${UNIT}`;

  function showEndpoints(result, fullText) {
    const { parts } = result;
    const isPair = parts.length === 2;
    // Display the two endpoint blocks from equations(). Keep its numbers, operators and row order.
    const blocks = fullText.split('\n\n');
    for (const [index, key] of ['min', 'max'].entries()) {
      const low = key === 'min';
      const pick = id(`${key}-pick`);
      const expanded = id(`${key}-expanded`);
      const expression = id(`${key}-expression`);
      expanded.hidden = !isPair;
      id(key).textContent = mm(result[key]);
      if (!isPair) {
        pick.textContent = low ? '加算は下端・減算は上端' : '加算は上端・減算は下端';
        expanded.textContent = '';
        expression.textContent = '';
        continue;
      }
      pick.textContent = parts.map((part, i) => {
        const plus = part.sign === '+';
        const operator = plus ? (i ? ' + ' : '') : (i ? ' − ' : '−');
        return `${operator}${letter(i)} ${plus === low ? '下端' : '上端'}`;
      }).join('');
      const [adjustments, dimensions] = blocks[2 + index].split('\n');
      expanded.textContent = adjustments.slice(adjustments.indexOf(' = ') + 3);
      expression.textContent = dimensions.trimStart().slice(0, dimensions.trimStart().lastIndexOf(' = ') + 3);
    }
    id('endpoint-note').textContent = parts.some(part => part.sign === '-')
      ? '引く寸法が大きいほど、結果は小さくなります。'
      : '加算では、各寸法の同じ側の端を使います。';
  }

  function drawRange(result) {
    const { nominal, min, max } = result;
    const clearance = result.mode === 'clearance';
    let left = min < nominal ? min : nominal;
    let right = max > nominal ? max : nominal;
    if (clearance && left > 0n) left = 0n;
    if (clearance && right < 0n) right = 0n;
    // Quantize only SVG positions, after subtracting the origin in integer units.
    const position = value => right === left ? '50%' : `${7 + Number((value - left) * 86000n / (right - left)) / 1000}%`;
    function vertical(key, value) {
      const line = id(key);
      const x = position(value);
      line.setAttribute('x1', x);
      line.setAttribute('x2', x);
    }
    id('interval').setAttribute('x1', position(min));
    id('interval').setAttribute('x2', position(max));
    vertical('cap-low', min);
    vertical('cap-high', max);
    vertical('nominal-stem', nominal);
    id('nominal-dot').setAttribute('cx', position(nominal));
    const containsZero = left <= 0n && right >= 0n;
    id('zero-mark').style.display = containsZero ? '' : 'none';
    let origin;
    if (containsZero) {
      vertical('zero-axis', 0n);
      const x = position(0n);
      id('zero-text').setAttribute('x', x);
      const fraction = parseFloat(x);
      id('zero-text').setAttribute('text-anchor', fraction < 15 ? 'start' : fraction > 85 ? 'end' : 'middle');
      origin = '破線は 0 mm。';
    } else {
      origin = left > 0n ? '0 mm は図の左側です。' : '0 mm は図の右側です。';
    }
    id('chart-title').textContent = clearance ? 'すきまの範囲（穴径 − 部品径）' : '符号付き寸法和の範囲';
    id('chart-description').textContent = `下限 ${mm(min)}、上限 ${mm(max)}、基準値 ${mm(nominal)}。`;
    const ends = min === max ? '下限と上限は同じ縦線です。' : '縦線は下限・上限。';
    id('chart-note').textContent = `${ends}白丸は基準値。${origin}`;
  }

  const clearanceText = {
    negative: '入力範囲の全域で、すきまは負です（干渉）。',
    'negative-touch': '干渉または接触です。上限の 0 mm で接触します。',
    crossing: '干渉の可能性があります。範囲は 0 mm をまたぎ、負なら干渉、0 mm で接触、正ならすきまがあります。',
    touch: '入力範囲の全域ですきまは 0 mm です（接触）。',
    'touch-positive': '下限の 0 mm で接触し、それより上では正のすきまがあります。',
    positive: '入力範囲の全域で、正のすきまがあります。'
  };

  function contributions(parts) {
    const fragment = document.createDocumentFragment();
    parts.forEach((part, i) => {
      const card = element('article', '', 'contribution');
      const operation = part.sign === '+' ? '加算' : '減算';
      const name = part.name || `寸法 ${i + 1}`;
      card.append(element('h3', `${i + 1}. ${name}（${operation}）`));
      const list = element('dl', '', 'break-grid');
      const fields = [
        ['下側偏差 / 上側偏差', pair(part.lower, part.upper, signed)],
        ['実寸法の入力範囲', pair(part.physicalLow, part.physicalHigh)],
        ['基準値への寄与', `${signed(part.nominal)} ${UNIT}`],
        ['下限 / 上限への寄与', pair(part.min, part.max, signed)]
      ];
      for (const [label, value] of fields) {
        const group = document.createElement('div');
        group.append(element('dt', label), element('dd', value));
        list.append(group);
      }
      card.append(list);
      fragment.append(card);
    });
    id('contributions').replaceChildren(fragment);
  }

  function status(text, state) {
    const node = id('status');
    node.dataset.state = state;
    if (node.textContent !== text) node.textContent = text;
  }

  function clearReport() {
    id('report').hidden = true;
    id('part-report').hidden = true;
    id('empty-result').hidden = false;
    for (const key of ['nominal', 'min', 'max', 'variation', 'assessment', 'substitution', 'contributions', 'chart-note', 'chart-description', 'endpoint-note', 'min-pick', 'max-pick', 'min-expression', 'max-expression', 'min-expanded', 'max-expanded']) {
      id(key).replaceChildren();
    }
  }

  function refresh() {
    for (const field of area.querySelectorAll('[aria-invalid]')) {
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-describedby');
    }
    for (const error of area.querySelectorAll('.row-error:not([hidden])')) {
      error.hidden = true;
      error.textContent = '';
    }
    let result;
    try {
      result = calculate(rows, mode.value);
    } catch (error) {
      clearReport();
      if (!(error instanceof model.InputError)) throw error;
      let message = error.message;
      if (error.index !== null) {
        const card = area.children[error.index];
        const field = card.querySelector(`[data-key="${error.field}"]`);
        const note = card.querySelector('.row-error');
        field.setAttribute('aria-invalid', 'true');
        field.setAttribute('aria-describedby', note.id);
        note.textContent = message;
        note.hidden = false;
        message = `寸法 ${error.index + 1}：${message}`;
      }
      status(message, 'invalid');
      return;
    }
    const fullText = equations(result);
    showEndpoints(result, fullText);
    id('nominal-label').textContent = result.mode === 'clearance' ? '基準すきま' : '基準寸法和';
    id('nominal').textContent = mm(result.nominal);
    id('variation').textContent = pair(result.lowerDeviation, result.upperDeviation, signed);
    id('assessment').textContent = result.mode === 'clearance' ? clearanceText[result.clearance] : '符号は寸法和の向きを表します。0 mm は、加算分と減算分が等しい位置です。';
    drawRange(result);
    contributions(result.parts);
    id('substitution').textContent = fullText;
    id('empty-result').hidden = true;
    id('report').hidden = false;
    id('part-report').hidden = false;
    status('入力は有効です。指定した範囲で計算しました。', 'valid');
  }

  function modeHelp() {
    id('mode-help').textContent = mode.value === 'clearance' ? '穴径（＋）から部品径（−）を引きます。' : '寸法は 2～8 行。A − B を試すには「穴と軸のすきま」を選びます。';
  }

  function restore() {
    const example = getPreset(preset.value);
    rows = example.rows;
    mode.value = example.mode;
    modeHelp();
    renderRows();
  }

  function edit(event) {
    const field = event.target.closest('[data-key]');
    if (!field) return;
    const card = field.closest('.dimension');
    const row = rows[Number(card.dataset.index)];
    const key = field.dataset.key;
    if (row[key] === field.value) return;
    row[key] = field.value;
    if (key === 'kind' || key === 'sign') configureCard(card, row);
    refresh();
  }
  area.addEventListener('input', edit);
  area.addEventListener('change', edit);
  area.addEventListener('click', event => {
    const remove = event.target.closest('.remove');
    if (!remove || rows.length <= MIN_ROWS) return;
    const index = Number(remove.closest('.dimension').dataset.index);
    rows.splice(index, 1);
    renderRows(Math.min(index, rows.length - 1));
  });
  id('add-row').addEventListener('click', () => {
    if (rows.length >= MAX_ROWS) return;
    rows.push(newRow());
    renderRows(rows.length - 1);
  });
  mode.addEventListener('change', () => {
    modeHelp();
    Array.from(area.children).forEach((card, i) => configureCard(card, rows[i]));
    refresh();
  });
  preset.addEventListener('change', restore);
  id('reset').addEventListener('click', restore);
  preset.value = 'stack';
  restore();
}
