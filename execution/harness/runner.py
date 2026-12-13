# Sandbox test runner for Python. Runs INSIDE the container.
#
# It only receives the test INPUTS (/work/cases.json). Expected answers stay on the host,
# which compares them itself, so user code cannot mark itself as "passed".
# Every line it prints starts with a per-run nonce read from stdin before user code loads;
# the host ignores all other output.
import json
import runpy
import sys

NONCE = sys.stdin.readline().strip()
_out = sys.stdout


def emit(tag, payload=""):
    _out.write(NONCE + ":" + tag + ":" + payload + "\n")
    _out.flush()


with open("/work/cases.json", encoding="utf-8") as f:
    CASES = json.load(f)

emit("READY")

try:
    ns = runpy.run_path("/work/solution.py", run_name="solution")
except SyntaxError as e:
    emit("COMPILE_ERROR", json.dumps("%s (line %s)" % (e.msg, e.lineno)))
    sys.exit(1)
except BaseException as e:  # includes exit() called while loading
    emit("LOAD_ERROR", json.dumps((type(e).__name__ + ": " + str(e))[:300]))
    sys.exit(1)

fn = ns.get("solve")
if not callable(fn):
    cls = ns.get("Solution")
    if isinstance(cls, type):
        fn = getattr(cls(), "solve", None)
if not callable(fn):
    emit("NO_ENTRY", json.dumps("Define a function solve(...) or a class Solution with a method solve(...)."))
    sys.exit(1)

for i, args in enumerate(CASES):
    try:
        actual = fn(*args)
    except Exception as e:
        emit("CASE", json.dumps({"i": i, "error": (type(e).__name__ + ": " + str(e))[:300]}))
        continue
    try:
        payload = json.dumps({"i": i, "actual": actual}, allow_nan=False)
    except (TypeError, ValueError):
        payload = json.dumps({"i": i, "error": "The answer must be plain data (numbers, text, true/false, lists)."})
    emit("CASE", payload)
