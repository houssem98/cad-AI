import pytest

from adapter import Adapter, outcome
from adapter_contract import CASES, EXPORT_FORMATS, TYPES, check_adapter
from adapter_double import DoubleAdapter
from adapter_kernel import KernelAdapter
from operation_schema import validate_operation

ADAPTERS = [
    pytest.param(lambda d: DoubleAdapter(), id="double-full"),
    pytest.param(lambda d: DoubleAdapter(lacks={"fillet", "import"}), id="double-partial"),
    pytest.param(lambda d: KernelAdapter(artifact_dir=d), id="kernel"),
]


@pytest.mark.parametrize("make", ADAPTERS)
def test_adapter_meets_the_contract(make, tmp_path):
    assert check_adapter(make(str(tmp_path))) == []


def test_contract_cases_are_valid_operations():
    for op in CASES:
        assert validate_operation(op) == [], op["id"]


def test_every_operation_type_has_a_contract_case():
    assert {op["type"] for op in CASES} == set(TYPES)


def test_every_export_format_has_a_contract_case():
    assert {op["params"]["format"] for op in CASES if op["type"] == "export"} == set(EXPORT_FORMATS)


class LyingDouble(DoubleAdapter):
    create_feature = Adapter.create_feature


def test_contract_fails_a_double_that_claims_an_operation_it_lacks():
    problems = check_adapter(LyingDouble())
    assert any("extrude: claimed supported but returned unsupported" in p for p in problems), problems


class LyingDeleteDouble(DoubleAdapter):
    """Claims delete_feature and reports every deletion done, without removing anything."""

    def __init__(self):
        super().__init__()
        self.lacks -= {"delete_feature"}

    def delete_feature(self, op):
        return outcome("succeeded", result={"id": op["id"]})


def test_contract_fails_an_adapter_that_reports_a_deletion_it_did_not_make():  # L13 T5 C8
    problems = check_adapter(LyingDeleteDouble())
    assert any("c17 delete_feature: reported a deletion" in p for p in problems), problems


class OverclaimingDouble(DoubleAdapter):
    def capabilities(self):
        return {**super().capabilities(), "operations": {**super().capabilities()["operations"], "mate": "supported"}}


def test_contract_fails_a_manifest_claiming_a_type_the_schema_lacks():
    assert any("mate" in p for p in check_adapter(OverclaimingDouble()))


def test_adapter_called_directly_with_an_operation_it_lacks_returns_unsupported():
    op = next(c for c in CASES if c["type"] == "fillet")
    out = DoubleAdapter(lacks={"fillet"}).run(op)
    assert out["status"] == "unsupported" and out["error"]["code"] == "unsupported"


class DrawingClaimingDouble(DoubleAdapter):  # was assembly, which the cases build since L15 T2
    def capabilities(self):
        return {**super().capabilities(), "documents": ["part", "drawing"]}


def test_contract_fails_a_manifest_claiming_a_document_kind_no_case_covers():
    assert any("drawing" in p for p in check_adapter(DrawingClaimingDouble()))


class FormatsWithoutExport(DoubleAdapter):
    def capabilities(self):
        return {**super().capabilities(), "exports": ["step"]}


def test_contract_fails_export_formats_listed_while_export_is_unsupported():
    assert any("export formats" in p for p in check_adapter(FormatsWithoutExport()))


class FilelessExportDouble(DoubleAdapter):
    """Claims STEP export but writes no file and measures no re-import."""

    def capabilities(self):
        m = super().capabilities()
        return {**m, "exports": ["step"], "operations": {**m["operations"], "export": "supported"}}

    def export_document(self, op):
        return outcome("succeeded", result={"artifact": op["id"]})


def test_contract_fails_an_export_with_no_file_or_reimport():
    problems = check_adapter(FilelessExportDouble())
    assert any(p.startswith("c13 export") and "file" in p for p in problems), problems
    assert any(p.startswith("c13 export") and "re-import" in p for p in problems), problems


def test_export_to_an_unlisted_format_returns_unsupported():
    op = next(c for c in CASES if c["type"] == "export" and c["params"]["format"] == "brep")
    out = FilelessExportDouble().run(op)
    assert out["status"] == "unsupported" and out["error"]["code"] == "unsupported"


class NoCadVersion(DoubleAdapter):
    def capabilities(self):
        m = super().capabilities()
        del m["cad_version"]
        return m


def test_contract_fails_a_manifest_that_does_not_name_its_cad_version():
    # L10 T4: the task manifest names the CAD application's version, so every adapter must report one.
    assert "manifest lacks cad_version" in check_adapter(NoCadVersion())


def test_the_kernel_reports_the_build123d_it_runs_on():
    from importlib.metadata import version
    assert KernelAdapter().capabilities()["cad_version"] == "build123d %s" % version("build123d")
