# -*- mode: python ; coding: utf-8 -*-
"""Spécification PyInstaller pour le backend local MT5Dash (--onedir --noconsole)."""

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

a = Analysis(
    ["app/main.py"],
    pathex=["."],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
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
