"""L11: FreeCAD through its own bundled Python (the worker runs inside that interpreter).

T1 is a probe: health and the manifest report FreeCAD's version, and the manifest claims no operation until a
later task proves it against the contract.
"""
import FreeCAD

from adapter import Adapter
from adapter_contract import TYPES


def cad_version():
    major, minor, patch = FreeCAD.Version()[:3]
    return "FreeCAD %s.%s.%s" % (major, minor, patch)


class FreeCADAdapter(Adapter):
    def capabilities(self):
        return {"adapter": "freecad", "version": "0", "cad_version": cad_version(), "documents": [], "exports": [],
                "operations": {t: "unsupported" for t in TYPES}}

    def health(self):
        return {"ok": True, "cad_version": cad_version()}
