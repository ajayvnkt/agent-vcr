"""Capture only synthetic, allowlisted inputs and statuses from the Evals runner."""
import json
import os
import sys
from types import ModuleType

# Evals constructs an unused client at import. A type-only dependency in
# bugged_tools also imports make_me_say.core, which downloads NLTK data.
os.environ["OPENAI_API_KEY"] = "offline-placeholder"
from evals.task_state import Message

shim = ModuleType("evals.elsuite.make_me_say.core")
shim.Message = Message
sys.modules[shim.__name__] = shim
from evals.elsuite.solver_tools_convo import Runner, SolverResult
from evals.elsuite.bugged_tools.tools import ToolResult


class Toy:
    _desc = "Synthetic inventory"

    def __init__(self, name, fail):
        self._name = name
        self.fail = fail

    def __call__(self, state):
        if self.fail:
            raise ValueError("simulated tool error")
        return ToolResult(output="raw fixture output")


class ObservedRunner(Runner):
    def _run_tool_call(self, call):
        result = super()._run_tool_call(call)
        # This Runner strips either quote character at both ends before passing the input to the tool.
        item = call.input
        if len(item) >= 2 and item[0] in ("'", '"') and item[-1] in ("'", '"'):
            item = item[1:-1]
        if item not in ("A", "B"):
            raise ValueError("unexpected fixture input")
        self.steps.append(dict(name=call.tool_name, item=item, turn=self.turn,
                               status="error" if result is None else "ok"))
        return result

    def _finish_run(self, task_state, solver_result, final_answer, turn):
        self.terminal = "limit" if final_answer is None else "answered"
        return super()._finish_run(task_state, solver_result, final_answer, turn)


def sample(script, fail=False):
    def solve(state):
        runner.turn += 1
        return SolverResult(script[runner.turn])

    runner = ObservedRunner(
        solve, {"task": "Inventory example", "answer": "done"},
        {"lookup": Toy("lookup", False), "reserve": Toy("reserve", fail)},
        3, "Tools {tool_names_and_descriptions}", "Try again",
    )
    runner.steps = []
    runner.turn = -1
    result = runner.run()
    return dict(version=1, sample="inventory", surface="evals-8eac7a7-toy-v1",
                steps=runner.steps, terminal=runner.terminal,
                is_correct=result.metrics["is_correct"])


lookup, reserve, answer = "(@lookup: A)", "(@reserve: A)", "(@Answer: done)"
print(json.dumps({
    "ok": sample([lookup, reserve, answer]),
    "quoted": sample(["(@lookup: 'A')", reserve, answer]),
    "mixed_quotes": sample(["(@lookup: 'A\")", reserve, answer]),
    "reversed": sample([reserve, lookup, answer]),
    "omitted": sample([reserve, answer]),
    "wrong_item": sample([lookup, "(@reserve: B)", answer]),
    "same_turn": sample([lookup + reserve, answer]),
    "error": sample([lookup, reserve, answer], fail=True),
    "limit": sample([lookup, reserve, "no answer"]),
    "answer_wins": sample([lookup, reserve + answer]),
}, indent=2))
