"""Ship NStudio's Python engine compiled instead of as readable source.

For each module X.py this writes _X.pyc (bytecode, docstrings removed) and a
tiny X.py loader, so START-NSTUDIO.bat, `import X` and the auto-updater keep
working unchanged. The bytecode only runs on the same Python version
(the installer bundles that Python).

    python packaging/protect_py.py <repo root> <out folder>
"""
import ast, importlib._bootstrap_external as ext, sys
from pathlib import Path

MODULES = ['app_update', 'credential_store', 'integrations', 'local_server', 'longform', 'startup_tools', 'vision']
STUB = '''# NStudio v1.0 - MADE BY n1r0ntv. Loads the compiled engine (_{name}.pyc).
import importlib.util as _u, os as _o, sys as _s
_spec = _u.spec_from_file_location(__name__, _o.path.join(_o.path.dirname(_o.path.abspath(__file__)), '_{name}.pyc'))
_mod = _u.module_from_spec(_spec); _s.modules[__name__] = _mod; _spec.loader.exec_module(_mod)
'''


class NoDocs(ast.NodeTransformer):
    def _strip(self, node):
        self.generic_visit(node)
        body = node.body
        if body and isinstance(body[0], ast.Expr) and isinstance(body[0].value, ast.Constant) and isinstance(body[0].value.value, str):
            node.body = body[1:] or [ast.Pass()]
        return node
    visit_Module = visit_FunctionDef = visit_AsyncFunctionDef = visit_ClassDef = _strip


def main(root, out):
    root, out = Path(root), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for name in MODULES:
        tree = NoDocs().visit(ast.parse((root / f'{name}.py').read_text(encoding='utf-8'), f'{name}.py'))
        ast.fix_missing_locations(tree)
        code = compile(tree, f'{name}.py', 'exec', dont_inherit=True)
        (out / f'_{name}.pyc').write_bytes(ext._code_to_timestamp_pyc(code, 0, 0))
        (out / f'{name}.py').write_text(STUB.format(name=name), encoding='utf-8')
    print(f'Compiled {len(MODULES)} Python modules for Python {sys.version_info[0]}.{sys.version_info[1]}.')


if __name__ == '__main__':
    main(*sys.argv[1:3])
