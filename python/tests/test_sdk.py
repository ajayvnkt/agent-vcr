import asyncio
import tempfile
import unittest
from pathlib import Path
from agent_vcr import Recorder, load_trace, assert_run


class SDKTests(unittest.TestCase):
    def test_capture(self):
        r = Recorder()
        @r.tool("charge")
        def charge(order, amount=1):
            return amount

        @r.tool("lookup")
        async def lookup(order):
            return order

        order = {"id": "a"}
        self.assertEqual(asyncio.run(lookup(order)), order)
        self.assertEqual(charge(order), 1)
        expected = r.trace()
        order["id"] = "b"
        self.assertEqual(expected["calls"][1]["args"], {"order": {"id": "a"}, "amount": 1})
        with tempfile.TemporaryDirectory() as d:
            path = r.write(Path(d) / "trace.json")
            assert_run(load_trace(path), r.trace())
            with self.assertRaises(FileExistsError):
                r.write(path)
        expected["calls"].reverse()
        with self.assertRaises(AssertionError):
            assert_run(expected, r.trace())

    def test_refuses_ambiguous_data(self):
        for value in ('1.0000000000000001', 'NaN', '9007199254740992', '1,"id":2', '-0'):
            with self.subTest(value=value), tempfile.TemporaryDirectory() as d:
                path = Path(d) / "a"
                path.write_text('{"version":1,"calls":[{"name":"test","args":{"id":'+value+'}}]}')
                with self.assertRaises(ValueError):
                    load_trace(path)

    def test_strict_types_and_empty(self):
        r = Recorder()
        assert_run(r.trace(), r.trace())
        r.record("read", {"id": True})
        s = Recorder()
        s.record("read", {"id": 1})
        with self.assertRaises(AssertionError):
            assert_run(r.trace(), s.trace())
        with self.assertRaises(ValueError):
            assert_run({}, {})

    def test_attempt_on_error(self):
        r = Recorder()
        @r.tool("fail")
        def fail():
            raise RuntimeError()
        with self.assertRaises(RuntimeError):
            fail()
        self.assertEqual(len(r.trace()["calls"]), 1)

    def test_portable_keys(self):
        r = Recorder()
        with self.assertRaises(ValueError, msg="reserved key accepted"):
            r.record("f", {"__proto__": 1})
        r.record("f", {"alpha": 3, "2": 4, "1": {"x": 1, "0": "b"}})
        with tempfile.TemporaryDirectory() as d:
            data = load_trace(r.write(Path(d) / "keys.json"))
            args = data["calls"][0]["args"]
            self.assertEqual(list(args), ["1", "2", "alpha"])
            self.assertEqual(list(args["1"]), ["0", "x"])
