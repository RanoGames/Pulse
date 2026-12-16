// A deliberately small Python subset for Aurora. Never evaluate source as JS,
// expose host objects to field access, or pass callable values to the editor.
// Each run has isolated globals and a shared budget across calls and loops.
type Item = number | string
type Value = Item | Item[] | Map<string, Item>
type Vars = Map<string, Value>
type Line = { n: number; indent: number; tokens: string[] }
type Expr = (state: State) => Value
type Statement = (state: State) => Value | undefined
type Fn = (args: Value[], line: Line) => Value
type State = {
  vars: Vars
  functions: Map<string, Fn>
  stats: { steps: number; depth: number; printed: Item[]; rangePrints: number; loopPrints: number; reportedPower?: Value }
}
type Input = {
  variables?: Record<string, Value>
  helpers?: Record<string, (...args: number[]) => number>
  call?: { name: string; args: number[] }
}

function fail(line: Line, message: string): never {
  throw new Error('Строка ' + line.n + '. ' + message)
}

function tokenize(code: string): Line[] {
  if (code.length > 1500) throw new Error('Для этой задачи хватит 1500 символов. Сократи программу.')
  const lines: Line[] = []
  let open = 0
  code.split(/\r\n?|\n/).forEach((raw, i) => {
    const tokens = raw.match(/#[^\n]*|"(?:[^"\\]|\\["'\\])*"|'(?:[^'\\]|\\["'\\])*'|[\p{L}_][\p{L}_0-9]*|[0-9]+|==|!=|<=|>=|\+=|-=|[^\s]/gu) ?? []
    if (tokens.at(-1)?.startsWith('#')) tokens.pop()
    if (!tokens.length) return
    const indent = raw.match(/^[ \t]*/)![0].replace(/\t/g, '        ').length
    // Let long headers, routes and function calls wrap on a phone.
    const line = { n: i + 1, indent, tokens }
    if (tokens.some(t => /^["'«»“”‘’]$/.test(t))) fail(line, 'Обрами текст парой прямых кавычек, например "Север".')
    if (open > 0) lines.at(-1)!.tokens.push(...tokens)
    else lines.push(line)
    if (lines.length > 24 || lines.at(-1)!.tokens.length > 64) fail(line, 'Сократи код до нескольких простых команд.')
    for (const token of tokens) {
      if (token === '[' || token === '(') open++
      if (token === ']' || token === ')') open--
      if (open < 0) fail(line, 'Проверь скобки. Нашлась лишняя закрывающая скобка.')
    }
  })
  if (!lines.length) throw new Error('Напиши команду и попробуй ещё раз.')
  return lines
}

const isName = (s: string) => /^[\p{L}_][\p{L}_0-9]*$/u.test(s) &&
  !/^(?:False|None|True|and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield|print|range)$/.test(s)

function scalar(value: Value, line: Line): Item {
  if (typeof value !== 'string' && typeof value !== 'number') fail(line, 'Здесь нужно одно значение. Выбери элемент по ключу или номеру.')
  return value
}

function integer(value: Value, line: Line): number {
  if (typeof value !== 'number') fail(line, 'Нужно целое число без кавычек.')
  return value
}

function calculate(a: Value, op: string, b: Value, line: Line): Value {
  if (typeof a === 'number' && typeof b === 'number') {
    const value = op === '+' ? a + b : a - b
    if (!Number.isSafeInteger(value)) fail(line, 'Число слишком большое.')
    return value
  }
  if (op === '+' && typeof a === 'string' && typeof b === 'string') {
    if (a.length + b.length > 1500) fail(line, 'Слишком длинная строка.')
    return a + b
  }
  if (op === '+' && Array.isArray(a) && Array.isArray(b)) {
    if (a.length + b.length > 20) fail(line, 'Список слишком длинный. Оставь не больше 20 элементов.')
    return a.concat(b)
  }
  fail(line, 'Складывай два числа, две строки или два списка. Вычитать можно только числа.')
}

function invoke(state: State, name: string, values: Value[], line: Line): Value {
  if (name === 'len') {
    const arg = values[0]
    if (values.length !== 1 || typeof arg === 'number') fail(line, 'В len() передай строку, список или словарь.')
    return arg instanceof Map ? arg.size : arg.length
  }
  if (name === 'min' || name === 'max') {
    const args = values.length === 1 && Array.isArray(values[0]) ? values[0] : values.length >= 2 ? values : []
    if (!args.length) fail(line, 'Передай в ' + name + '() два числа или непустой список чисел.')
    const numbers = args.map(v => integer(v, line))
    return name === 'min' ? Math.min(...numbers) : Math.max(...numbers)
  }
  if (name === 'range') {
    if (!values.length || values.length > 3) fail(line, 'В range() передай конец или начало, конец и шаг.')
    const args = values.map(v => integer(v, line))
    if (args.length === 1) args.unshift(0)
    const [start, stop, step = 1] = args
    if (!step) fail(line, 'Шаг range() не может быть нулём.')
    const count = Math.max(0, Math.ceil((stop - start) / step))
    if (count > 20) fail(line, 'Допустимо до 20 повторов цикла.')
    return Array.from({ length: count }, (_, n) => start + n * step)
  }
  const fn = state.functions.get(name)
  if (!fn) fail(line, 'Не нашёл функцию ' + name + '(). Проверь имя и объявление def.')
  return fn(values, line)
}

// Parse once so invalid syntax is caught even in an unused branch.
function expression(line: Line, tokens: string[]): Expr {
  const choice = tokens.indexOf('if')
  if (choice >= 0) {
    const otherwise = tokens.indexOf('else', choice + 1)
    if (otherwise < 0) fail(line, 'После условия в выражении укажи else и второй вариант.')
    const test = condition({ ...line, tokens: tokens.slice(choice, otherwise) })
    const yes = expression(line, tokens.slice(0, choice))
    const no = expression(line, tokens.slice(otherwise + 1))
    return state => test(state) ? yes(state) : no(state)
  }
  let i = 0
  function sequence(end: string): Expr[] {
    const items: Expr[] = []
    while (tokens[i] !== end) {
      items.push(sum())
      if (tokens[i] === end) break
      if (tokens[i++] !== ',') fail(line, 'Раздели значения запятыми и закрой скобку ' + end)
    }
    i++
    return items
  }
  function atom(): Expr {
    const t = tokens[i++]
    if (!t) fail(line, 'Пропущено число, имя переменной или текст в кавычках.')
    if (t === '(') {
      const inner = sum()
      if (tokens[i++] !== ')') fail(line, 'Закрой круглую скобку.')
      return inner
    }
    if (t === '[') {
      const items = sequence(']')
      if (items.length > 20) fail(line, 'Для задания хватит списка из 20 элементов.')
      return state => items.map(item => scalar(item(state), line))
    }
    if (t === '+' || t === '-') {
      const arg = atom()
      return state => {
        const val = integer(arg(state), line)
        return t === '-' ? -val : val
      }
    }
    if (/^["']/.test(t)) return () => t.slice(1, -1).replace(/\\(["'\\])/g, '$1')
    if (/^\d+$/.test(t)) {
      if (/^0\d*[1-9]/.test(t) || Number(t) > 1_000_000) fail(line, 'Используй небольшое целое число без ведущих нулей.')
      return () => Number(t)
    }
    if (tokens[i] === '(' && (isName(t) || t === 'range')) {
      i++
      const args = sequence(')')
      return state => invoke(state, t, args.map(expr => expr(state)), line)
    }
    if (!isName(t)) fail(line, 'Нужны число, переменная или текст в кавычках.')
    const variable: Expr = state => state.vars.get(t) ?? fail(line, 'Не знаю переменную «' + t + '». Проверь имя. Текст пиши в кавычках.')
    if (tokens[i] !== '[') return variable
    i++
    const key = sum()
    if (tokens[i++] !== ']') fail(line, 'Закрой квадратную скобку после ключа.')
    return state => {
      const collection = variable(state)
      const index = key(state)
      if (collection instanceof Map) {
        if (typeof index !== 'string') fail(line, 'В словаре ключом служит название остановки.')
        return collection.get(index) ?? fail(line, 'В словаре нет ключа «' + index + '». Используй название из route.')
      }
      if (!Array.isArray(collection)) fail(line, 'По номеру выбирают элемент списка, по ключу — значение из словаря.')
      return collection.at(integer(index, line)) ?? fail(line, 'Такого элемента нет. Нумерация начинается с нуля.')
    }
  }
  function sum(): Expr {
    let result = atom()
    while (tokens[i] === '+' || tokens[i] === '-') {
      const op = tokens[i++]
      const left = result
      const right = atom()
      result = state => calculate(left(state), op, right(state), line)
    }
    return result
  }
  const value = sum()
  if (i !== tokens.length) fail(line, 'Проверь скобки и знаки. В учебной версии доступны сложение и вычитание.')
  return value
}

function condition(line: Line): (state: State) => boolean {
  let t = line.tokens.slice(1)
  if (t[0] === '(' && t.at(-1) === ')' && t.filter(v => v === '(').length === 1) t = t.slice(1, -1)
  const i = t.findIndex(v => ['<', '>', '>=', '<=', '==', '!='].includes(v))
  if (i < 0) fail(line, 'Сравни значения с помощью <, >, <=, >=, == или !=.')
  const left = expression(line, t.slice(0, i))
  const right = expression(line, t.slice(i + 1))
  return state => {
    const a = scalar(left(state), line)
    const b = scalar(right(state), line)
    if (t[i] === '==') return a === b
    if (t[i] === '!=') return a !== b
    if (typeof a !== 'number' || typeof b !== 'number') fail(line, 'Для сравнения нужны два числа без кавычек.')
    switch (t[i]) {
      case '<': return a < b
      case '>': return a > b
      case '>=': return a >= b
      default: return a <= b
    }
  }
}

function simple(line: Line, insideFunction: boolean): Statement {
  const { tokens: t } = line
  if (t[0] === 'return') {
    if (!insideFunction) fail(line, 'Запиши return внутри функции с отступом.')
    return expression(line, t.slice(1))
  }
  if (t[0] === 'assert') {
    const test = condition(line)
    return state => {
      if (!test(state)) fail(line, 'Проверка не прошла. Сравни результат функции с ожидаемым значением.')
      return undefined
    }
  }
  if (t[0] === 'print') {
    if (t[1] !== '(' || t.at(-1) !== ')') fail(line, 'Помести значение в скобки, например print("Север").')
    const value = expression(line, t.slice(2, -1))
    return state => {
      const { vars, stats } = state
      if (stats.printed.length >= 20) fail(line, 'Получилось больше 20 строк. Проверь диапазон цикла.')
      if (t.includes('power')) stats.reportedPower = vars.get('power')
      stats.printed.push(scalar(value(state), line))
      return undefined
    }
  }
  if (isName(t[0]) && ['=', '+=', '-='].includes(t[1])) {
    const value = expression(line, t[1] === '=' ? t.slice(2) : [t[0], t[1][0], '(', ...t.slice(2), ')'])
    return state => {
      state.vars.set(t[0], value(state))
      return undefined
    }
  }
  fail(line, 'Проверь команду. Здесь доступны присваивание, print(), for, if, else, def, return и assert.')
}

function step(state: State) {
  if (++state.stats.steps > 500) throw new Error('Слишком много шагов. Сократи число циклов или вызовов функции.')
}

function loop(line: Line, body: Statement): Statement {
  const { tokens: t } = line
  if (!t[1] || !isName(t[1]) || t[2] !== 'in') fail(line, 'Запиши цикл по образцу for stop in route:')
  const iterable = expression(line, t.slice(3))
  return state => {
    const values = iterable(state)
    if (!Array.isArray(values)) fail(line, 'После in укажи список или range().')
    for (const value of values) {
      step(state)
      state.vars.set(t[1], value)
      const before = state.stats.printed.length
      const result = body(state)
      if (result !== undefined) return result
      if (state.stats.printed.length === before + 1) {
        state.stats.loopPrints++
        if (t[3] === 'range') state.stats.rangePrints++
      }
    }
    return undefined
  }
}

function define(line: Line, body: Statement): Statement {
  const t = line.tokens
  const name = t[1]
  if (!name || !isName(name) || t[2] !== '(' || t.at(-1) !== ')') fail(line, 'Объяви функцию по образцу def board(waiting, free):')
  const args: string[] = []
  for (let i = 3; i < t.length - 1; i += 2) {
    if (!isName(t[i]) || args.includes(t[i]) || ![',', ')'].includes(t[i+1])) fail(line, 'Раздели имена параметров запятыми. Каждое имя нужно один раз.')
    args.push(t[i])
  }
  return state => {
    state.functions.set(name, (values, at) => {
      step(state)
      if (values.length !== args.length) fail(at, 'Ожидалось аргументов в ' + name + '() — ' + args.length + '. Получено — ' + values.length + '.')
      if (++state.stats.depth > 6) fail(at, 'Слишком много вложенных вызовов. Проверь, не вызывает ли функция саму себя.')
      const vars = new Map(state.vars)
      args.forEach((key, i) => vars.set(key, values[i]))
      const result = body({ ...state, vars })
      state.stats.depth--
      return result ?? fail(line, 'Функция ' + name + '() должна вернуть результат через return для каждого случая.')
    })
    return undefined
  }
}

export function compileLesson(code: string) {
  const lines = tokenize(code)
  let cursor = 0
  function block(line: Line, insideFunction: boolean): Statement {
    const colon = line.tokens.indexOf(':')
    if (colon < 0) fail(line, 'В конце заголовка поставь двоеточие.')
    const inline = line.tokens.slice(colon + 1)
    line.tokens = line.tokens.slice(0, colon)
    if (inline.length) return simple({ ...line, tokens: inline }, insideFunction)
    const indent = lines[cursor]?.indent
    if (!(indent > line.indent)) fail(line, 'На следующей строке сделай отступ, например четыре пробела.')
    return suite(indent, insideFunction)
  }
  function suite(indent: number, insideFunction: boolean): Statement {
    const actions: Statement[] = []
    while (cursor < lines.length && lines[cursor].indent >= indent) {
      const line = lines[cursor++]
      if (line.indent !== indent) fail(line, 'Проверь отступ. Команды одного блока должны начинаться в одной колонке.')
      const first = line.tokens[0]
      if (first === 'def') {
        if (indent) fail(line, 'Объяви функцию без отступа, в начале строки.')
        actions.push(define(line, block(line, true)))
      } else if (first === 'for') {
        actions.push(loop(line, block(line, insideFunction)))
      } else if (first === 'if') {
        const yes = block(line, insideFunction)
        const test = condition(line)
        const next = lines[cursor]
        let no: Statement | undefined
        if (next?.tokens[0] === 'else' && next.indent === indent) {
          if (next.tokens[1] !== ':') fail(next, 'Поставь else: на одном уровне с if.')
          no = block(lines[cursor++], insideFunction)
        }
        actions.push(state => test(state) ? yes(state) : no?.(state))
      } else actions.push(simple(line, insideFunction))
    }
    return state => {
      for (const act of actions) {
        const result = act(state)
        if (result !== undefined) return result
      }
      return undefined
    }
  }
  const execute = suite(0, false)
  return ({ variables, helpers, call }: Input = {}) => {
    const state: State = {
      vars: new Map(Object.entries(variables ?? {})),
      functions: new Map(),
      stats: { steps: 0, depth: 0, printed: [], rangePrints: 0, loopPrints: 0 },
    }
    for (const [name, fn] of Object.entries(helpers ?? {})) {
      state.functions.set(name, (values, at) => {
        if (values.length !== fn.length) fail(at, 'В ' + name + '() передай ' + fn.length + ' аргумента.')
        return fn(...values.map(v => integer(v, at)))
      })
    }
    execute(state)
    const answer = call && invoke(state, call.name, call.args, lines[0])
    return { ...state.stats, vars: state.vars, output: state.stats.printed.join('\n'), answer }
  }
}
