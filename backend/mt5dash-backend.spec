# -*- mode: python ; coding: utf-8 -*-
"""Spécification PyInstaller autonome pour le backend local MT5Dash (--onedir --noconsole)."""

import os
from PyInstaller.utils.hooks import collect_data_files, collect_dynamic_libs, collect_submodules

hiddenimports = [
    "uvicorn.logging",
    "uvicorn.loops",
    "uvicorn.loops.auto",
    "uvicorn.protocols",
    "uvicorn.protocols.http",
    "uvicorn.protocols.http.auto",
    "uvicorn.protocols.http.h11_impl",
    "uvicorn.protocols.websockets",
    "uvicorn.protocols.websockets.auto",
    "uvicorn.lifespan",
    "uvicorn.lifespan.on",
    "anyio._backends._asyncio",
    "fastapi",
    "starlette",
    "pydantic",
    "pydantic_core",
    "MetaTrader5",
    "numpy",
    "numpy._core",
    "numpy._core.multiarray",
    "multipart",
    "python_multipart",
    "app",
    "app.main",
    "app.storage",
    "app.sync",
    "app.stats",
    "app.sources",
    "app.sources.base",
    "app.sources.mt5_source",
]
hiddenimports += collect_submodules("uvicorn")
hiddenimports += collect_submodules("python_multipart")

datas = collect_data_files("MetaTrader5")
binaries = collect_dynamic_libs("MetaTrader5") + collect_dynamic_libs("numpy")

# Inclut les runtimes VC++ critiques pour fonctionner sur un Windows vierge
_system32 = os.path.join(os.environ.get("SystemRoot", r"C:\Windows"), "System32")
for _dll in ("msvcp140.dll", "vcruntime140.dll", "vcruntime140_1.dll"):
    _dll_path = os.path.join(_system32, _dll)
    if os.path.isfile(_dll_path):
        binaries.append((_dll_path, "."))

excludes = [
    "pytest",
    "mypy",
    "ruff",
    "httpx",
    "tkinter",
    "_tkinter",
    "unittest",
    "pydoc",
    "doctest",
    "setuptools",
    "wheel",
    "pip",
    "pkg_resources",
    "distutils",
    "numpy.tests",
    "numpy.testing",
    "numpy.f2py",
    "numpy.distutils",
]

a = Analysis(
    ["app/main.py"],
    pathex=["."],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=["pyi_rth_mt5dash_isolated.py"],
    excludes=excludes,
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="mt5dash-backend",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="mt5dash-backend",
)
