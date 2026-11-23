"""L11 T1: the FreeCAD adapter, driven through the real worker running in FreeCAD's own Python."""
import json
import os
import subprocess
from pathlib import Path

from adapter import Adapter
from adapter_contract import check_adapter

WORKER = Path(__file__).parent / "main.py"


class WorkerProxy(Adapter):
    """An adapter that forwards each call to a worker process over its stdio protocol."""

    def __init__(self, python):
        self.proc = subprocess.Popen([python, str(WORKER), "--adapter", "freecad"], stdin=subprocess.PIPE,
                                     stdout=subprocess.PIPE, text=True, encoding="utf-8")

    def _ask(self, msg):
        self.proc.stdin.write(json.dumps(msg) + "\n")
        self.proc.stdin.flush()
        line = self.proc.stdout.readline()
        assert line, "the FreeCAD worker exited (exit code %s)" % self.proc.poll()
        return json.loads(line)

    def health(self):
        return self._ask({"kind": "health"})

    def capabilities(self):
        return self._ask({"kind": "capabilities"})["manifest"]

    def run(self, op):
        r = self._ask({"kind": "op", "operation": op})
        return {k: r.get(k) for k in ("status", "result", "verification", "error")}

    def close(self):
        self.proc.stdin.close()
        self.proc.wait(30)


def freecad_python():
    path = os.environ.get("FREECAD_PYTHON")
    assert path, "set FREECAD_PYTHON to FreeCAD's bundled python.exe (L11 T1); this test fails rather than skips"
    return path


def test_the_freecad_worker_reports_its_version_and_meets_the_contract_claiming_nothing():
    w = WorkerProxy(freecad_python())
    try:
        h = w.health()
        assert h["ok"] and h["cad_version"].startswith("FreeCAD 1.1."), h
        m = w.capabilities()
        assert m["adapter"] == "freecad" and m["cad_version"] == h["cad_version"], m
        assert set(m["operations"].values()) == {"unsupported"} and m["exports"] == [] and m["documents"] == [], m
        assert check_adapter(w) == []
    finally:
        w.close()
