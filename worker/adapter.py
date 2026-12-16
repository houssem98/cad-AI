METHODS = {
    "new_part": "create_part",
    "sketch_rectangle": "create_sketch",
    "sketch_circle": "create_sketch",
    "sketch_polyline": "create_sketch",
    "extrude": "create_feature",
    "cut": "create_feature",
    "hole": "create_feature",
    "fillet": "create_feature",
    "chamfer": "create_feature",
    "modify_dimension": "modify_feature",
    "assign_material": "apply_material",
    "inspect": "inspect_geometry",
    "export": "export_document",
    "import": "import_document",
    "delete_feature": "delete_feature",
    "new_assembly": "create_assembly",
    "add_component": "create_assembly",
    "check_interference": "check_interference",
}


class PreconditionFailed(Exception):
    """An identifier, document or prior feature the operation needs does not exist."""

    def __init__(self, message, details=None):
        super().__init__(message)
        self.details = details  # the typed error's details, such as the features a deletion would break (L13 T4)


class VerificationFailed(Exception):
    """The engine built the operation, but the result fails the operation's own check (a cut that removed nothing)."""


class Unsupported(Exception):
    """The adapter cannot do this for this input (a STEP-to-CAD rebuild of a freeform part)."""


def outcome(status, result=None, verification=None, error=None):
    return {"status": status, "result": result, "verification": verification, "error": error}


def unsupported(what):
    return outcome("unsupported", error={"code": "unsupported", "message": "%s is not supported by this adapter" % what})


class Adapter:
    """One CAD back end. Operation methods take a validated envelope and return outcome(...)."""

    def run(self, op):
        manifest = self.capabilities()
        kind = op["type"]
        if manifest["operations"].get(kind) != "supported":
            return unsupported(kind)
        if kind == "export" and op["params"]["format"] not in manifest["exports"]:
            return unsupported("export to %s" % op["params"]["format"])
        try:
            return getattr(self, METHODS[kind])(op)
        except NotImplementedError:
            return unsupported(kind)
        except PreconditionFailed as e:
            return outcome("failed", error={"code": "precondition_failed", "message": str(e), **({"details": e.details} if e.details else {})})
        except VerificationFailed as e:
            return outcome("failed", error={"code": "verification_failed", "message": str(e)})
        except Exception as e:
            return outcome("failed", error={"code": "kernel_error", "message": str(e)})

    def connect(self): raise NotImplementedError
    def disconnect(self): raise NotImplementedError
    def health(self): raise NotImplementedError
    def capabilities(self): raise NotImplementedError
    def get_active_document(self): raise NotImplementedError
    def get_document_metadata(self): raise NotImplementedError
    def inspect_feature_tree(self, op): raise NotImplementedError
    def inspect_geometry(self, op): raise NotImplementedError
    def create_part(self, op): raise NotImplementedError
    def create_sketch(self, op): raise NotImplementedError
    def create_feature(self, op): raise NotImplementedError
    def modify_feature(self, op): raise NotImplementedError
    def apply_material(self, op): raise NotImplementedError
    def create_assembly(self, op): raise NotImplementedError
    def create_drawing(self, op): raise NotImplementedError
    def check_interference(self, op): raise NotImplementedError
    def export_document(self, op): raise NotImplementedError
    def import_document(self, op): raise NotImplementedError
    def delete_feature(self, op): raise NotImplementedError
    def validate_geometry(self, op): raise NotImplementedError
    def tessellate(self, document): raise NotImplementedError
    def rebuild_plan(self, document): raise NotImplementedError
    def draw_document(self, document, folder): raise NotImplementedError
    def compare(self, document, other): raise NotImplementedError
    def save_checkpoint(self, document, path): raise NotImplementedError
    def load_checkpoint(self, document, path): raise NotImplementedError
