"""Bounded interpreter for Aurora's ten Python lessons (LegacyPython.ts).

Only inspect parsed syntax. Values are integers, text, small lists, and the
lesson's own stop map. No Python objects, builtins or globals from the host
are exposed to submissions.
"""
import ast


_ROUTE = ["Вокзал", "Мэрия", "Парк"]
_ALLOWED = (
    ast.Module, ast.Assign, ast.AugAssign, ast.For, ast.If, ast.FunctionDef,
    ast.arguments, ast.arg, ast.Return, ast.Assert, ast.Expr,
    ast.Constant, ast.Name, ast.List, ast.Subscript, ast.Call, ast.IfExp,
    ast.Compare, ast.Eq, ast.NotEq, ast.Lt, ast.Gt, ast.LtE, ast.GtE,
    ast.UnaryOp, ast.UAdd, ast.USub, ast.BinOp, ast.Add, ast.Sub, ast.Load, ast.Store,
)


def _require(ok):
    if not ok:
        raise ValueError("Unsupported lesson operation")


def _parse(code):
    _require(0 < len(code) <= 1500)
    tree = ast.parse(code)
    nodes = list(ast.walk(tree))
    _require(len(nodes) <= 512 and len({n.lineno for n in nodes if isinstance(n, ast.stmt)}) <= 24)
    calls = {"print", "len", "min", "max", "range", "board", "after_stop"}
    calls.update(n.name for n in tree.body if isinstance(n, ast.FunctionDef))
    for node in nodes:
        _require(isinstance(node, _ALLOWED))
        if isinstance(node, ast.FunctionDef):
            a = node.args
            _require(node in tree.body and not node.decorator_list and not node.returns)
            _require(not (a.posonlyargs or a.defaults or a.kwonlyargs or a.vararg or a.kwarg))
            _require(not any(arg.annotation for arg in a.args))
            _require(len({arg.arg for arg in a.args}) == len(a.args))
        elif isinstance(node, ast.Call):
            _require(isinstance(node.func, ast.Name) and node.func.id in calls and not node.keywords)
        elif isinstance(node, ast.Expr):
            _require(isinstance(node.value, ast.Call) and isinstance(node.value.func, ast.Name)
                     and node.value.func.id == "print" and len(node.value.args) == 1)
        elif isinstance(node, ast.Assign):
            _require(len(node.targets) == 1 and isinstance(node.targets[0], ast.Name))
        elif isinstance(node, (ast.For, ast.AugAssign)):
            _require(isinstance(node.target, ast.Name))
            _require(not isinstance(node, ast.For) or not node.orelse)
        elif isinstance(node, ast.Constant):
            _require(type(node.value) is str or type(node.value) is int and node.value <= 1_000_000)
        elif isinstance(node, ast.Compare):
            _require(len(node.ops) == 1)
    return tree.body


def _scalar(value):
    _require(type(value) in (str, int))
    return value


def _combine(a, op, b):
    if type(a) is int and type(b) is int:
        result = a + b if isinstance(op, ast.Add) else a - b
        _require(abs(result) < 2**53)
        return result
    _require(isinstance(op, ast.Add) and type(a) is type(b) and type(a) in (str, list))
    _require(len(a) + len(b) <= (20 if type(a) is list else 1500))
    return a + b


def _after_stop(onboard, waiting, capacity):
    return min(onboard + waiting, capacity)


class _Shift:
    """One fresh set of inputs. Nested functions and loops share all budgets."""

    def __init__(self, body, lesson, **variables):
        self.lesson = lesson
        self.variables = variables
        self.functions = {}
        self.printed = []
        self.loop_prints = self.range_prints = 0
        self.reported_power = None
        self.steps = self.depth = 0
        _require(self.block(body, variables) is None)

    def step(self):
        self.steps += 1
        _require(self.steps <= 5000)

    def call(self, name, args):
        if name == "len":
            _require(len(args) == 1 and type(args[0]) in (list, dict, str))
            return len(args[0])
        if name in ("min", "max"):
            if len(args) == 1 and isinstance(args[0], list):
                args = args[0]
            else:
                _require(len(args) >= 2)
            _require(args and all(type(n) is int for n in args))
            return min(args) if name == "min" else max(args)
        if name == "range":
            _require(1 <= len(args) <= 3 and all(type(n) is int for n in args))
            items = range(*args)
            _require(len(items) <= 20)
            return list(items)
        if name == "board" and self.lesson in (9, 10):
            _require(len(args) == 2 and all(type(n) is int for n in args))
            return min(args)
        if name == "after_stop" and self.lesson == 10:
            _require(len(args) == 3 and all(type(n) is int for n in args))
            return _after_stop(*args)
        fn = self.functions[name]
        _require(self.depth < 6 and len(fn.args.args) == len(args))
        scope = self.variables | {arg.arg: value for arg, value in zip(fn.args.args, args)}
        self.depth += 1
        answer = self.block(fn.body, scope)
        self.depth -= 1
        _require(answer is not None)
        return answer

    def test(self, node, scope):
        _require(isinstance(node, ast.Compare))
        a = _scalar(self.value(node.left, scope))
        b = _scalar(self.value(node.comparators[0], scope))
        op = node.ops[0]
        if isinstance(op, ast.Eq):
            return a == b
        if isinstance(op, ast.NotEq):
            return a != b
        _require(type(a) is int and type(b) is int)
        return {ast.Lt: a < b, ast.Gt: a > b, ast.LtE: a <= b, ast.GtE: a >= b}[type(op)]

    def value(self, node, scope):
        self.step()
        if isinstance(node, ast.Name):
            return scope[node.id]
        if isinstance(node, ast.Constant):
            return node.value
        if isinstance(node, ast.List):
            _require(len(node.elts) <= 20)
            return [_scalar(self.value(item, scope)) for item in node.elts]
        if isinstance(node, ast.Subscript):
            items = self.value(node.value, scope)
            key = self.value(node.slice, scope)
            _require(type(items) is list and type(key) is int or type(items) is dict and type(key) is str)
            return items[key]
        if isinstance(node, ast.UnaryOp):
            value = self.value(node.operand, scope)
            _require(type(value) is int)
            return -value if isinstance(node.op, ast.USub) else value
        if isinstance(node, ast.BinOp):
            return _combine(self.value(node.left, scope), node.op, self.value(node.right, scope))
        if isinstance(node, ast.IfExp):
            return self.value(node.body if self.test(node.test, scope) else node.orelse, scope)
        if isinstance(node, ast.Call):
            return self.call(node.func.id, [self.value(arg, scope) for arg in node.args])
        raise ValueError

    def block(self, body, scope):
        for node in body:
            self.step()
            if isinstance(node, ast.FunctionDef):
                self.functions[node.name] = node
            elif isinstance(node, ast.Return):
                _require(self.depth)
                return self.value(node.value, scope)
            elif isinstance(node, ast.Assert):
                _require(node.msg is None and self.test(node.test, scope))
            elif isinstance(node, ast.Assign):
                scope[node.targets[0].id] = self.value(node.value, scope)
            elif isinstance(node, ast.AugAssign):
                key = node.target.id
                scope[key] = _combine(scope[key], node.op, self.value(node.value, scope))
            elif isinstance(node, ast.Expr):
                _require(len(self.printed) < 20)
                arg = node.value.args[0]
                if any(isinstance(n, ast.Name) and n.id == "power" for n in ast.walk(arg)):
                    self.reported_power = scope.get("power")
                self.printed.append(_scalar(self.value(arg, scope)))
            elif isinstance(node, ast.If):
                result = self.block(node.body if self.test(node.test, scope) else node.orelse, scope)
                if result is not None:
                    return result
            elif isinstance(node, ast.For):
                items = self.value(node.iter, scope)
                _require(isinstance(items, list))
                for item in items:
                    scope[node.target.id] = item
                    before = len(self.printed)
                    result = self.block(node.body, scope)
                    if result is not None:
                        return result
                    if len(self.printed) == before + 1:
                        self.loop_prints += 1
                        if isinstance(node.iter, ast.Call) and node.iter.func.id == "range":
                            self.range_prints += 1
            else:
                raise ValueError


def _matches(lesson, body):
    def run(**variables):
        return _Shift(body, lesson, **variables)

    if lesson == 1:
        return run().printed == ["Аврора"]
    if lesson == 2:
        shift = run()
        return shift.variables.get("power") == shift.reported_power == 100 and shift.printed == [100]
    if lesson == 3:
        shift = run()
        return shift.range_prints == 4 and shift.printed == [1, 2, 3, 4]
    if lesson == 4:
        return all(run(lux=lux).printed == ["ВКЛ" if lux < 30 else "ВЫКЛ"] for lux in (5, 29, 30, 85))
    if lesson == 5:
        for capacity, onboard in ((8, 5), (8, 8), (6, 0), (12, 4)):
            shift = run(capacity=capacity, onboard=onboard)
            free = capacity - onboard
            if (shift.variables["capacity"] != capacity or shift.variables["onboard"] != onboard
                    or shift.variables["free"] != free or shift.printed != [free]):
                return False
        return True
    if lesson == 6:
        shift = run()
        return shift.variables.get("route") == shift.printed == _ROUTE and shift.loop_prints == 3
    if lesson == 8:
        return all(run().call("board", pair) == min(pair)
                   for pair in ((5, 2), (2, 5), (0, 3), (4, 0), (3, 3), (7, 4)))
    if lesson == 9:
        return all(run().call("after_stop", args) == _after_stop(*args)
                   for args in ((7, 3, 8), (4, 0, 8), (8, 2, 8), (0, 3, 8), (2, 1, 6), (3, 5, 6)))
    if lesson not in (7, 10):
        return False
    for route, counts, capacity in ((_ROUTE, [3, 4, 3], 8), (_ROUTE, [3, 1, 1], 6),
                                    (_ROUTE, [0, 0, 0], 8), (_ROUTE[::-1], [4, 0, 3], 4)):
        shift = run(route=route, waiting=dict(zip(route, counts)), capacity=capacity)
        expected = counts
        if lesson == 10:
            loads = [min(sum(counts[:i]), capacity) for i in range(1, len(route) + 1)]
            expected = [*loads, sum(counts) - loads[-1]]
        if shift.loop_prints != len(route) or shift.printed != expected:
            return False
    return True


def check_lesson(lesson, code):
    try:
        return _matches(lesson, _parse(code))
    except (SyntaxError, ValueError, LookupError, TypeError, OverflowError, RecursionError):
        return False
