import { compileLesson } from './CityPython.ts'

export type Mission = {
  title: string
  task: string
  initial: string
  docs: string
  example: string
  hint: string
  success: string
}

export type MissionResult = {
  ok: boolean
  output: string
  message: string
  sign?: string
  power?: number
  lights?: number[]
  bus?: {
    free?: number
    route?: string[]
    queues?: number[]
    boarded?: number
    onboard?: number
    loads?: number[]
    left?: number
  }
}

export const missions: Mission[] = [
  {
    title: 'Вывеска города',
    task: 'В городе погас свет. Начни с вывески на въезде. Верни пропущенную букву, чтобы получилось «Аврора».',
    initial: 'print("Авроа")',
    docs: 'print() выводит текст на экран. Возьми текст в одинарные или двойные кавычки. Сами кавычки на вывеске не появятся.',
    example: 'print("Север")',
    hint: 'Между «о» и последней «а» пропущена «р». Проверь, что получилось ровно «Аврора».',
    success: 'Вывеска «Аврора» зажглась. Въезд в город открыт!',
  },
  {
    title: 'Электростанция',
    task: 'Станция работает на 10%. Задай переменной power значение 100 и выведи её через print, чтобы запитать весь город.',
    initial: 'power = 10\nprint(power)',
    docs: 'Знак = сохраняет значение в переменной. Числа пишут без кавычек. Передай имя переменной в print(), чтобы увидеть её значение.',
    example: 'charge = 80\nprint(charge)',
    hint: 'Замени 10 на 100 в первой строке. В скобках оставь имя power без кавычек.',
    success: 'Станция вышла на полную мощность. В домах зажёгся свет!',
  },
  {
    title: 'Уличные фонари',
    task: 'К озеру ведёт улица с четырьмя фонарями. Исправь цикл for, чтобы он вывел номера от 1 до 4 по порядку, каждый с новой строки.',
    initial: 'for lamp in range(1, 4):\n    print(lamp)',
    docs: 'Цикл for повторяет команду для каждого числа из range(). Правая граница в диапазон не входит. В примере появятся 2, 3 и 4. После двоеточия сделай отступ.',
    example: 'for n in range(2, 5):\n    print(n)',
    hint: 'Чтобы последним числом стало 4, укажи в range вторую границу на единицу больше.',
    success: 'Все четыре фонаря горят. Осталось осветить причал!',
  },
  {
    title: 'Датчик света',
    task: 'Лодке нужен свет на причале. Исправь условие для датчика. Если lux ниже 30, выведи «ВКЛ». При 30 и выше выведи «ВЫКЛ».',
    initial: 'if lux > 30:\n    print("ВКЛ")\nelse:\n    print("ВЫКЛ")',
    docs: 'if проверяет условие. Если оно верно, выполняется первый блок. Иначе выполняется блок else. В примере обогрев включится, когда температура опустится ниже нуля.',
    example: 'if temp < 0:\n    print("ВКЛ")\nelse:\n    print("ВЫКЛ")',
    hint: 'Острый конец знака < указывает на меньшее число. При lux = 30 свет уже должен быть выключен.',
    success: 'Огни причала зажглись. У вокзала ждут студенты. Пора запускать автобус!',
  },
  {
    title: 'Свободные места',
    task: 'В автобусе 8 мест, занято 5. Исправь формулу для free, чтобы табло показывало свободные места при любой загрузке.',
    initial: 'free = capacity + onboard\nprint(free)',
    docs: 'Диспетчер передаёт программе два числа. capacity — всего мест, onboard — уже в салоне. Их значения меняются при проверке. Впиши формулу, которая работает и для пустого, и для полного автобуса.',
    example: 'stock = 12\nsold = 7\nprint(stock - sold)',
    hint: 'От общего числа мест отними число занятых. Менять нужно только знак в первой строке.',
    success: 'Табло работает. В салоне пять пассажиров, свободно ещё три места.',
  },
  {
    title: 'Маршрут автобуса',
    task: 'Автобус пропускает мэрию. Добавь «Мэрия» между вокзалом и парком в список route. Выведи каждую остановку в цикле.',
    initial: 'route = ["Вокзал", "Парк"]\nfor stop in route:\n    print(stop)',
    docs: 'Список хранит значения в заданном порядке. В квадратных скобках перечисли их через запятую. В каждом повторе for переменная stop получает следующее название. В университете только высадка, его в список посадки не включай.',
    example: 'places = ["Порт", "Мост"]\nfor name in places:\n    print(name)',
    hint: 'Вставь "Мэрия", перед "Парк". Сохрани прямые кавычки вокруг каждого названия.',
    success: 'Теперь автобус заедет и к мэрии. На маршруте три остановки для посадки.',
  },
  {
    title: 'Люди на остановках',
    task: 'Все табло показывают очередь вокзала. В цикле выведи число ожидающих на каждой остановке из словаря waiting.',
    initial: 'for stop in route:\n    print(waiting["Вокзал"])',
    docs: 'У тебя уже есть список route и словарь waiting. Словарь связывает название остановки с числом людей. В квадратных скобках можно указать ключ напрямую или переменную, которая хранит этот ключ.',
    example: 'place = "Парк"\nprint(waiting[place])',
    hint: 'Подставь stop вместо "Вокзал". Имя переменной пишется без кавычек.',
    success: 'На вокзале ждут трое, у мэрии четверо и в парке ещё трое.',
  },
  {
    title: 'Посадка в автобус',
    task: 'Ждут пятеро, свободно два места. Исправь функцию board так, чтобы она возвращала число тех, кто может войти. Проверь и случай, когда людей меньше, чем мест.',
    initial: 'def board(waiting, free):\n    return waiting',
    docs: 'def объявляет функцию. Здесь waiting — число людей в очереди, free — свободные места. Команда return завершает функцию и отдаёт ответ. Можно сравнить числа через if или взять меньшее через min.',
    example: 'def tickets(guests, seats):\n    if guests < seats:\n        return guests\n    return seats',
    hint: 'Замени return waiting на return min(waiting, free). При пустой очереди или полном салоне ответом будет 0.',
    success: 'Двое сели в автобус. Остальные трое дождутся следующего рейса.',
  },
  {
    title: 'Пропавшие пассажиры',
    task: 'В салоне было семь человек, вошёл ещё один. Табло показывает одного! Исправь after_stop, чтобы она возвращала общее число пассажиров после посадки.',
    initial: 'def after_stop(onboard, waiting, capacity):\n    free = capacity - onboard\n    boarded = board(waiting, free)\n    return boarded',
    docs: 'Функция board уже подключена. Она считает только вошедших. Проверка assert сравнивает фактический ответ с ожидаемым. Можешь добавить свою проверку после функции, без отступа.',
    example: 'assert after_stop(7, 3, 8) == 8\nassert after_stop(4, 0, 8) == 4',
    hint: 'В последней строке верни onboard + boarded. Тогда даже на пустой остановке пассажиры останутся в салоне.',
    success: 'Никто не пропал. Семеро были в автобусе, один вошёл, теперь заняты все восемь мест.',
  },
  {
    title: 'Ночной рейс',
    task: 'Запусти рейс до университета. На каждой остановке выведи число людей в салоне после посадки. После цикла выведи, сколько человек осталось ждать.',
    initial: 'onboard = 0\ntotal = 0\nfor stop in route:\n    queue = waiting[stop]\n    total = total + queue\n    onboard = queue\n    print(onboard)\nprint(total)',
    docs: 'Диспетчер передаёт route, waiting и capacity. На каждой остановке queue человек хотят войти. Функция after_stop возвращает новое число пассажиров с учётом вместимости. Все едут до конечной. total считает всех желающих, включая тех, кто остался ждать.',
    example: 'people = after_stop(7, 3, 8)\nprint(people)  # 8\nprint(10 - people)  # 2',
    hint: 'Внутри цикла напиши onboard = after_stop(onboard, queue, capacity). В последней строке выведи print(total - onboard).',
    success: 'Восемь студентов доехали до университета. В парке ещё двое, нужен второй рейс!',
  },
]

// The first case drives the visible city. Other shifts catch hard-coded answers.
// Only ordinary data crosses the boundary between the editor and the scene.
const route = ['Вокзал', 'Мэрия', 'Парк']
const board = (waiting: number, free: number) => Math.min(waiting, free)
const after_stop = (onboard: number, waiting: number, capacity: number) => onboard + board(waiting, capacity - onboard)
const numeric = (v: unknown) => typeof v === 'number' ? v : undefined
const same = (values: unknown[], target: unknown[]) => values.length === target.length && target.every((v, i) => values[i] === v)

function busMission(index: number, run: ReturnType<typeof compileLesson>): MissionResult {
  const bus: NonNullable<MissionResult['bus']> = {}
  let output = ''
  const result = (error = '') => ({ ok: !error, message: error || missions[index].success, output, bus })

  if (index === 4) {
    for (const [i, [capacity, onboard]] of [[8, 5], [8, 8], [6, 0], [12, 4]].entries()) {
      const shift = run({ variables: { capacity, onboard } })
      const free = numeric(shift.vars.get('free'))
      if (i === 0) bus.free = free
      output = shift.output
      if (shift.vars.get('capacity') !== capacity || shift.vars.get('onboard') !== onboard)
        return result('Значения capacity и onboard уже передаёт диспетчер. Убери их присваивания и оставь формулу для free.')
      if (free === undefined) return result('Запиши число свободных мест в переменную free.')
      if (free !== capacity - onboard) return result('Всего мест — ' + capacity + ', занято — ' + onboard + '. Получилось ' + free + ', нужно ' + (capacity - onboard) + '. Проверь знак в формуле.')
      if (!same(shift.printed, [free])) return result('Выведи одно число через print(free).')
    }
    output = String(bus.free)
    return result()
  }

  if (index === 5) {
    const shift = run()
    output = shift.output
    const list = shift.vars.get('route')
    if (!Array.isArray(list)) return result('Создай список route в квадратных скобках.')
    bus.route = list.filter((v): v is string => typeof v === 'string')
    if (!same(list, route)) return result('Проверь порядок и названия. Сначала «Вокзал», затем «Мэрия», последним идёт «Парк».')
    if (shift.loopPrints !== route.length || !same(shift.printed, route)) return result('В цикле for выведи каждую остановку из списка route на отдельной строке.')
    return result()
  }

  if (index === 7 || index === 8) {
    const boarding = index === 7
    const name = boarding ? 'board' : 'after_stop'
    const cases = boarding
      ? [[5, 2], [2, 5], [0, 3], [4, 0], [3, 3], [7, 4]]
      : [[7, 3, 8], [4, 0, 8], [8, 2, 8], [0, 3, 8], [2, 1, 6], [3, 5, 6]]
    for (const [i, args] of cases.entries()) {
      const { answer } = run({ helpers: boarding ? undefined : { board }, call: { name, args } })
      const actual = numeric(answer)
      if (i === 0) {
        if (boarding) bus.boarded = actual
        else bus.onboard = actual
      }
      if (actual === undefined) return result('Функция ' + name + '() должна вернуть целое число без кавычек.')
      const [a, b, c] = args
      const expected = boarding ? board(a, b) : after_stop(a, b, c)
      output += (i ? '\n' : '') + name + '(' + args.join(', ') + ') → ' + actual
      if (actual !== expected) {
        const context = boarding ? 'Ждут ' + a + ', свободно мест — ' + b : 'В салоне было ' + a + ', вошли ' + (expected - a)
        return result(context + '. Функция вернула ' + actual + ', нужно ' + expected + '.')
      }
    }
    return result()
  }

  const queuesOnly = index === 6
  const shifts = [
    { stops: route, counts: [3, 4, 3], capacity: 8 },
    { stops: route, counts: [3, 1, 1], capacity: 6 },
    { stops: route, counts: [0, 0, 0], capacity: 8 },
    { stops: ['Парк', 'Мэрия', 'Вокзал'], counts: [4, 0, 3], capacity: 4 },
  ]
  for (const [i, { stops, counts, capacity }] of shifts.entries()) {
    const waiting = new Map(stops.map((stop, j) => [stop, counts[j]]))
    const { printed, loopPrints } = run({
      variables: { route: stops, waiting, capacity },
      helpers: queuesOnly ? undefined : { board, after_stop },
    })
    let onboard = 0
    const loads = counts.map(count => (onboard = after_stop(onboard, count, capacity)))
    const left = counts.reduce((a, b) => a + b, 0) - onboard
    const expected = queuesOnly ? counts : [...loads, left]
    if (i === 0) {
      const values = printed.slice(0, stops.length)
      if (values.every((v): v is number => typeof v === 'number')) {
        if (queuesOnly) bus.queues = values
        else {
          bus.loads = values
          bus.onboard = values.at(-1)
          bus.left = numeric(printed[stops.length])
        }
      }
      output = printed.join('\n')
    }
    if (loopPrints !== stops.length || printed.length !== expected.length) {
      return result(queuesOnly ? 'Выведи по одному числу для каждой остановки в цикле for.' :
        'Внутри цикла выводи пассажиров в салоне. После цикла без отступа выведи, сколько осталось ждать.')
    }
    const missed = expected.findIndex((value, j) => value !== printed[j])
    if (missed >= 0) {
      output = printed.join('\n')
      if (typeof printed[missed] !== 'number') return result('Выводи числа без кавычек. Названия остановок печатать не нужно.')
      const context = missed === stops.length ? 'После рейса ждут' : '«' + stops[missed] + '»' + (queuesOnly ? ', в очереди' : ', в салоне')
      return result(context + ' — ' + expected[missed] + '. Программа показала ' + printed[missed] + '. ' +
        (queuesOnly ? 'Бери ключ из переменной цикла.' : 'Проверь рейс на ' + capacity + ' мест с очередями ' + counts.join(', ') + '.'))
    }
  }
  return result()
}

export function runMission(index: number, code: string): MissionResult {
  try {
    const mission = missions[index]
    if (!mission) throw new Error('Выбери одно из заданий города.')
    const run = compileLesson(code)
    if (index >= 4) return busMission(index, run)
    const result = (output: string, error: string): MissionResult =>
      ({ ok: !error, output, message: error || mission.success })

    if (index === 3) {
      const readings = [5, 29, 30, 85].map(lux => ({
        lux, expected: lux < 30 ? 'ВКЛ' : 'ВЫКЛ', actual: run({ variables: { lux } }).output,
      }))
      const output = readings.map(r => r.lux + ' лк → ' + (r.actual || 'нет вывода')).join('\n')
      const missed = readings.find(r => r.actual !== r.expected)
      const error = missed ? 'При ' + missed.lux + ' лк нужно вывести «' + missed.expected + '». Проверь условие и обе ветки.' : ''
      return { ...result(output, error), lights: readings[0].actual === 'ВКЛ' ? [1, 2, 3, 4] : [] }
    }

    const { output, vars, printed, rangePrints, reportedPower } = run()
    if (index === 0) {
      const error = output === 'Аврора' ? '' : 'Сверь вывеску с архивом. Нужно вывести «Аврора» с заглавной буквы, без лишних пробелов.'
      return { ...result(output, error), sign: output.split('\n')[0].slice(0, 18) }
    }
    if (index === 1) {
      const power = vars.get('power')
      const error = typeof power !== 'number' ? 'Задай переменной power число без кавычек.'
        : power !== 100 ? 'Станции нужно ровно 100 единиц энергии. Проверь значение power.'
        : output !== '100' || reportedPower !== power
          ? 'Передай переменную power в print(), чтобы станция получила её значение.' : ''
      return { ...result(output, error), power: typeof power === 'number' ? Math.min(100, Math.max(0, power)) : 0 }
    }
    const error = !rangePrints || rangePrints !== printed.length ? 'Запусти фонари циклом for с range(). Выводи один номер за каждый повтор.'
      : output === '1\n2\n3\n4' ? '' : output === '1\n2\n3' ? 'Четвёртый фонарь тёмный. Правая граница range() не входит в цикл.'
        : 'Нужны номера 1, 2, 3 и 4 по одному на строке. Проверь начало и конец range().'
    return { ...result(output, error), lights: [1, 2, 3, 4].filter(n => printed.includes(n)) }
  } catch (error) {
    return { ok: false, output: '', message: error instanceof Error ? error.message : 'Проверь запись программы.' }
  }
}
