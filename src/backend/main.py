"""Visszafelé kompatibilitás: a régi ``uvicorn main:app`` parancs is működjön.

Az alkalmazás valójában az ``app`` csomagban van (``app/main.py``).
"""
from app.main import app  # noqa: F401
