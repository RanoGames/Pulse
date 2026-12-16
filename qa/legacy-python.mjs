// From the repo root, with Node 22.18+ or 24: node qa/legacy-python.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { missions, runMission } from '../frontend/src/LegacyPython.ts'

function solve(index, code) {
  const result = runMission(index, code)
  assert.equal(result.ok, true, code + '\n' + result.message)
  assert.equal(result.message, missions[index].success)
  return result
}

function reject(index, code, why) {
  const result = runMission(index, code)
  assert.equal(result.ok, false, code)
  assert.match(result.message, why ?? /\p{L}/u)
  return result
}

test('В начале поломки видны в городе и в выводе', () => {
  assert.equal(missions.length, 10)
  const [sign, power, lamps, auto] = missions.map((m, i) => reject(i, m.initial))
  assert.equal(sign.sign, 'Авроа')
  assert.equal(power.power, 10)
  assert.deepEqual(lamps.lights, [1, 2, 3])
  assert.deepEqual(auto.lights, [])
  assert.match(auto.output, /5 лк → ВЫКЛ/)
})

test('Вывеска принимает разные кавычки и точный текст', () => {
  assert.equal(solve(0, 'print("Аврора")').sign, 'Аврора')
  solve(0, "print ( 'Аврора' ) # исправил")
  solve(0, '# архив\r\ncity = "Авро" + "ра"\r\nprint(city)')
  assert.equal(reject(0, 'print("#1") # номер').sign, '#1')
  reject(0, 'print(Аврора)', /кавычк/)
  reject(0, 'print("Аврора ")')
  reject(0, 'print("аврора")')
  reject(0, 'print(«Аврора»)', /кавычек/)
  reject(0, 'print("Аврора)', /кавычек/)
  reject(0, 'print("Аврора"', /скобки/)
})

test('Станция принимает числовую переменную, проверяет и присваивание, и вывод', () => {
  assert.equal(solve(1, 'power = 100\nprint(power)').power, 100)
  solve(1, 'p = 10\npower = p + 90\nprint((power))')
  reject(1, 'power = "100"\nprint(power)', /без кавычек/)
  reject(1, 'print(100)')
  reject(1, 'power = 100\nprint(100)')
  reject(1, 'power = 100\nprint("power")')
  reject(1, 'power = 100')
  reject(1, 'power = 100\nprint(Power)', /Строка 2/)
  assert.equal(reject(1, 'power = -10\nprint(power)').power, 0)
  assert.equal(reject(1, 'power = 105\nprint(power)').power, 100)
})

test('За каждый фонарь отвечает один повтор цикла', () => {
  const lamps = solve(2, 'for lamp in range(1, 5):\n    print(lamp)')
  assert.deepEqual(lamps.lights, [1, 2, 3, 4])
  assert.equal(lamps.output, '1\n2\n3\n4')
  solve(2, 'for i in range(4):\n\tprint(i + 1)')
  solve(2, 'end = 4 + 1\nfor n in range(1, end, 1): print(n)')
  solve(2, 'for n in range(4, 0, -1):\n  print(5 - n)')
  reject(2, 'for n in range(1, 5):\nprint(n)', /отступ/)
  reject(2, 'for n in range(1, 5)\n    print(n)', /двоеточие/)
  reject(2, 'for n in range(1, 5, 0): print(n)', /нулём/)
  reject(2, 'for n in range(4): print(n)')
  const manual = 'print(1)\nprint(2)\nprint(3)\nprint(4)'
  reject(2, manual, /циклом/)
  reject(2, 'for i in range(0): print(i)\n' + manual, /циклом/)
  reject(2, 'for i in range(4): p = i\n' + manual, /циклом/)
  reject(2, 'for i in range(1):\n    ' + manual.replaceAll('\n', '\n    '), /циклом/)
})

test('Датчик проверяет ночь, день и обе стороны границы 30 лк', () => {
  const solved = solve(3, 'if lux < 30:\n    print("ВКЛ")\nelse:\n    print("ВЫКЛ")')
  assert.deepEqual(solved.lights, [1, 2, 3, 4])
  assert.equal(solved.output, '5 лк → ВКЛ\n29 лк → ВКЛ\n30 лк → ВЫКЛ\n85 лк → ВЫКЛ')
  solve(3, 'if (lux <= 29): print("ВКЛ")\nelse: print("ВЫКЛ")')
  solve(3, 'if 30 <= lux:\n    print("ВЫКЛ")\nelse:\n    print("ВКЛ")')
  solve(3, 's = "ВЫКЛ"\nif lux < 30:\n    s = "ВКЛ"\nprint(s)')
  reject(3, 'if lux <= 30: print("ВКЛ")\nelse: print("ВЫКЛ")', /30 лк/)
  reject(3, 'print("ВКЛ")')
  reject(3, 'lux = 5\nif lux < 30: print("ВКЛ")\nelse: print("ВЫКЛ")')
  reject(3, 'if lux < 30: print("ВКЛ")\nelse: print("ВЫКЛ"', /Строка 2/)
})

test('Ввод ограничен учебным подмножеством, состояние между запусками не переносится', () => {
  reject(10, 'print(1)')
  reject(0, '   # пусто')
  reject(1, 'print(power)', /переменную/)
  reject(0, 'import sys\nprint("Аврора")')
  reject(0, 'print("Аврора"); print(1)')
  reject(0, 'print("Аврора".lower())')
  reject(0, 'while True:\n    print("Аврора")')
  reject(0, 'print("Аврора")\nif 1 < 0: unsupported()')
  reject(2, 'for i in range(4):\n    for j in range(4):\n        print(i)')
  reject(2, 'for i in range(1000000): print(i)', /20 повторов/)
  reject(0, 'print("' + 'x'.repeat(1500) + '")', /1500/)
  reject(0, 'n = 0\n'.repeat(25), /Сократи/)
  reject(0, 'print(' + '('.repeat(70) + '1' + ')'.repeat(70) + ')', /Сократи/)
  reject(0, 'x = "a"\nfor i in range(20): x = x + x\nprint(x)', /длинная/)
  reject(2, 'for i in range(20): print(i)\nprint(21)', /20 строк/)
})

test('Билетное табло проверяет формулу на полном и пустом автобусе', () => {
  assert.equal(reject(4, missions[4].initial).bus.free, 13)
  const result = solve(4, 'free = capacity - onboard\nprint(free)')
  assert.equal(result.bus.free, 3)
  assert.equal(result.output, '3')
  solve(4, 'free = capacity\nfree -= onboard\nprint(free)')
  reject(4, 'free = 3\nprint(free)', /занято — 8/)
  reject(4, 'capacity = 8\nonboard = 5\nfree = capacity - onboard\nprint(free)', /диспетчер/)
  reject(4, 'free = capacity - onboard\nprint(3)', /print/)
  reject(4, 'print(capacity - onboard)', /free/)
})

test('Остановки идут в порядке списка, конечная только для высадки', () => {
  const list = 'route = ["Вокзал", "Мэрия", "Парк"]'
  assert.deepEqual(reject(5, missions[5].initial).bus.route, ['Вокзал', 'Парк'])
  assert.deepEqual(solve(5, list + '\nfor stop in route:\n    print(stop)').bus.route, ['Вокзал', 'Мэрия', 'Парк'])
  solve(5, list + '\nfor i in range(len(route)): print(route[i])')
  solve(5, 'route = [\n    "Вокзал", # первая\n    "Мэрия",\n    "Парк",\n]\nfor stop in route: print(stop)')
  solve(5, "route = ['Вокзал'] + ['Мэрия', 'Парк',]\nfor i in route: print(i)")
  reject(5, list + '\nprint("Вокзал")\nprint("Мэрия")\nprint("Парк")', /цикл/)
  reject(5, list + '\nfor stop in route: print("Мэрия")')
  reject(5, list + '\nprint(route[3])', /элемента/)
})

test('Очередь берётся по ключу каждой остановки, включая нулевую', () => {
  assert.deepEqual(reject(6, missions[6].initial).bus.queues, [3, 3, 3])
  const solved = solve(6, 'for stop in route:\n    print(waiting[stop])')
  assert.deepEqual(solved.bus.queues, [3, 4, 3])
  solve(6, 'for station in route:\n    people = waiting[station]\n    print(people)')
  reject(6, 'for stop in route: print(waiting["stop"])', /ключа/)
  reject(6, 'for stop in route: print(waiting[stop)', /скобку/)
  reject(6, 'for n in [3, 4, 3]: print(n)')
})

test('Посадка учитывает обе границы и разные записи функции', () => {
  assert.equal(reject(7, missions[7].initial).bus.boarded, 5)
  const def = 'def board(waiting, free):\n'
  assert.equal(solve(7, def + '    return min(waiting, free)').bus.boarded, 2)
  solve(7, def + '    if waiting < free:\n        return waiting\n    return free')
  solve(7, 'def board(q, f):\n  if q > f: return f\n  else: return q')
  solve(7, 'def board(q, f): return min([q, f])')
  solve(7, 'def board(q, f): return q if q <= f else f')
  solve(7, 'def board(q, f):\n    return min(\n        q,\n        f,\n    )')
  reject(7, def + '    return 2', /свободно/)
  reject(7, def + '    if waiting > free: return free', /return/)
  reject(7, def + '    print(min(waiting, free))', /return/)
  reject(7, 'def board(x): return x', /аргументов/)
  reject(7, 'def board(waiting, waiting): return waiting', /параметров/)
})

test('Пассажиры в салоне сохраняются, пользовательские проверки исполняются', () => {
  const def = 'def after_stop(onboard, waiting, capacity):\n'
  const fixed = missions[8].initial.replace('return boarded', 'return onboard + boarded')
  assert.equal(reject(8, missions[8].initial).bus.onboard, 1)
  assert.equal(solve(8, fixed + '\n' + missions[8].example).bus.onboard, 8)
  solve(8, def + '    return min(capacity, waiting + onboard)')
  reject(8, fixed + '\nassert after_stop(7, 3, 8) == 1', /Проверка/)
  reject(8, def + '    return 8', /было 4/)
})

test('Ночной рейс учитывает посадку на каждой остановке и возвращает данные для 3D', () => {
  const initial = missions[9].initial
  const fixed = initial.replace('onboard = queue', 'onboard = after_stop(onboard, queue, capacity)').replace('print(total)', 'print(total - onboard)')
  const result = solve(9, fixed)
  assert.deepEqual(result.bus, { loads: [3, 7, 8], onboard: 8, left: 2 })
  assert.equal(result.output, '3\n7\n8\n2')
  solve(9, 'people = 0\nleft = 0\nfor s in route:\n    n = board(waiting[s], capacity - people)\n    people += n\n    left += waiting[s] - n\n    print(people)\nprint(left)')
  assert.deepEqual(reject(9, initial).bus.loads, [3, 4, 3])
  reject(9, fixed.replace('total - onboard', 'total'), /После рейса/)
  reject(9, fixed.replace('total - onboard', '2'), /6 мест/)
  reject(9, 'for i in [3, 7, 8]: print(i)\nprint(2)')
  reject(9, fixed.replace('queue, capacity', 'queue, 8'), /4 мест/)
})

test('Вызовы, циклы, данные и доступ к окружению ограничены', () => {
  reject(7, 'def board(a, b): return board(a, b)', /вложенных вызовов/)
  reject(7, 'def board(a, b):\n    for i in range(20):\n        for j in range(20):\n            for k in range(20): n = 0\n    return min(a, b)', /шагов/)
  reject(7, 'def board(a, b): return [a, b]', /число/)
  reject(7, 'return min(2, 5)', /внутри/)
  reject(7, 'def board(a, b): return valueOf(a, b)', /Не нашёл/)
  reject(6, 'for s in route: print(waiting.get(s))')
  reject(6, 'for s in route: print(waiting["constructor"])', /ключа/)
  reject(6, 'for s in route: print(waiting[s])\nroute[0] = "Парк"')
  reject(5, 'x = [1]\nfor i in range(10): x += x', /длинный/)
  reject(5, 'x = [1]\nfor i in range(10): x = [x, x]', /одно значение/)
  reject(5, 'print(board(1, 2))', /Не нашёл/)
})
