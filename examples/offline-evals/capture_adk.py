"""Generate synthetic, flat tool spans with ADK's own v2 instrumentation."""
import json
import os

os.environ["ADK_TELEMETRY_SCHEMA_VERSION_OPT_IN"] = "otel_semconv_1_44"

from google.adk.events import Event
from google.adk.telemetry.tracing import trace_tool_call
from google.adk.tools import FunctionTool
from google.genai import types
from opentelemetry.sdk.trace import TracerProvider


def lookup(item: str):
    return {"found": item == "A"}


def reserve(item: str):
    return {"reserved": item == "A"}


tracer = TracerProvider().get_tracer("fixture")


def capture(actions, mode="SPAN_ONLY", omit_last_result=False, tied=False):
    os.environ["OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT"] = mode
    spans = []
    with tracer.start_as_current_span("invoke_agent fixture", start_time=1_700_000_000_000_000_000):
        for index, (action, item) in enumerate(actions):
            tool = FunctionTool(action)
            name = f"execute_tool {tool.name}"
            start = 1_700_000_000_000_000_000 + (0 if tied else index * 1000)
            with tracer.start_as_current_span(name, start_time=start) as span:
                response = types.FunctionResponse(
                    id=f"call-{index}", name=tool.name, response=action(item)
                )
                event = Event(author="fixture", content=types.Content(
                    role="user", parts=[types.Part(function_response=response)]
                ))
                if omit_last_result and index == len(actions) - 1:
                    event = None
                trace_tool_call(tool, {"item": item}, event, span=span)
                # Project only fields needed for this offline comparison.
                attrs = {k: v for k, v in span.attributes.items()
                         if k.startswith("gen_ai.tool.") or k == "gen_ai.operation.name"}
                spans.append(dict(name=name, traceId="a" * 32, spanId=f"{index+1:016x}",
                                  startTimeUnixNano=str(span.start_time), attributes=attrs))
    # Deliberately reverse export order. It must never decide tied timestamps.
    return spans[::-1]


expected = [(lookup, "A"), (reserve, "A")]
print(json.dumps({
    "ok": capture(expected),
    "reversed": capture(expected[::-1]),
    "wrong_item": capture([(lookup, "A"), (reserve, "B")]),
    "redacted": capture(expected, mode=""),
    "no_result": capture(expected, omit_last_result=True),
    "tied": capture(expected, tied=True),
}, indent=2))
