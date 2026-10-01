import pytest

from app.schemas import Word


@pytest.fixture
def mk():
    def _w(text: str, start: float, end: float) -> Word:
        return Word(text=text, start=start, end=end)

    return _w


@pytest.fixture
def w(mk):
    return mk
