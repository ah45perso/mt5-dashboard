"""Runtime hook PyInstaller : isole totalement le backend de tout Python local."""

from __future__ import annotations

import os
import sys

_HOSTILE_ENV_VARS = (
    "PYTHONHOME",
    "PYTHONPATH",
    "PYTHONSTARTUP",
    "PYTHONUSERBASE",
    "PYTHONEXECUTABLE",
    "VIRTUAL_ENV",
    "CONDA_PREFIX",
    "CONDA_DEFAULT_ENV",
    "CONDA_PYTHON_EXE",
)

for _var in _HOSTILE_ENV_VARS:
    os.environ.pop(_var, None)

os.environ["PYTHONNOUSERSITE"] = "1"
os.environ["PYTHONUTF8"] = "1"

# En mode frozen (--onedir), restreint sys.path au seul dossier interne du bundle
_meipass = getattr(sys, "_MEIPASS", None)
if isinstance(_meipass, str) and _meipass:
    _norm_root = os.path.normcase(os.path.abspath(_meipass))
    sys.path[:] = [
        p
        for p in sys.path
        if p and os.path.normcase(os.path.abspath(p)).startswith(_norm_root)
    ]

# Sécurité --noconsole : évite les AttributeError si stdout/stderr sont None
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w", encoding="utf-8")  # noqa: SIM115
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w", encoding="utf-8")  # noqa: SIM115
