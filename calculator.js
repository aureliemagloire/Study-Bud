// Calculator engine

function createCalculator() {
  const SYMBOL = { '+': '+', '-': '−', '*': '×', '/': '÷' };

  let current = '0';       // number/last result being typed
  let previous = null;     // left-hand number waiting
  let op = null;           // pending operator
  let awaiting = false;    // operator was pressed
  let justEvaluated = false;
  let expr = '';           // after =
  let error = null;

  const fmt = (n) => String(parseFloat(Number(n).toPrecision(12)));

  function compute(a, b, o) {
    switch (o) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': return b === 0 ? null : a / b;
      default: return b;
    }
  }

  function reset() {
    current = '0'; previous = null; op = null;
    awaiting = false; justEvaluated = false; expr = ''; error = null;
  }

  function fail() {
    reset();
    error = 'ERROR';
  }

  function press(key) {
    if (error) {
      reset();
      if (key === 'C' || key === 'back') return;
    }

    if (/^[0-9]$/.test(key)) {
      if (awaiting || justEvaluated) {
        current = key;
        if (justEvaluated) expr = '';
        awaiting = false;
        justEvaluated = false;
      } else if (current === '0') {
        current = key;
      } else if (current.replace(/[-.]/g, '').length < 12) {
        current += key;
      }
      return;
    }

    if (key === '.') {
      if (awaiting || justEvaluated) {
        current = '0.';
        if (justEvaluated) expr = '';
        awaiting = false;
        justEvaluated = false;
      } else if (!current.includes('.')) {
        current += '.';
      }
      return;
    }

    if ('+-*/'.includes(key)) {
      if (op && !awaiting) {
        const result = compute(previous, parseFloat(current), op);
        if (result === null) return fail();
        previous = result;
        current = fmt(result);
      } else if (!op) {
        previous = parseFloat(current);
      }
      op = key;
      awaiting = true;
      justEvaluated = false;
      expr = '';
      return;
    }

    if (key === '=') {
      if (!op) return;
      const b = parseFloat(current);
      const result = compute(previous, b, op);
      if (result === null) return fail();
      expr = `${fmt(previous)} ${SYMBOL[op]} ${fmt(b)} =`;
      current = fmt(result);
      previous = null;
      op = null;
      awaiting = false;
      justEvaluated = true;
      return;
    }

    if (key === '%') {
      current = fmt(parseFloat(current) / 100);
      awaiting = false;
      return;
    }

    if (key === 'neg') {
      if (current !== '0') current = current.startsWith('-') ? current.slice(1) : `-${current}`;
      return;
    }

    if (key === 'back') {
      if (awaiting || justEvaluated) return;
      current = current.slice(0, -1);
      if (current === '' || current === '-') current = '0';
      return;
    }

    if (key === 'C') reset();
  }

  return {
    press,
    display: () => error ?? current,
    expression: () => (op ? `${fmt(previous)} ${SYMBOL[op]}` : expr)
  };
}

if (typeof module !== 'undefined') module.exports = createCalculator;