import pytest

from app.schemas import Word

_ENV_KEYS = (
    "ELO_BETA_USER",
    "ELO_BETA_PASSWORD",
    "ELO_SECRET",
    "ELO_ASR_PROVIDER",
    "ASSEMBLYAI_API_KEY",
    "ELO_AAI_MODEL",
    "ELO_AAI_LANGUAGE",
    "ELO_FAKE_ASR",
    "ELO_ASR_MODEL",
)


@pytest.fixture(autouse=True)
def hermetic_env(monkeypatch):
    """测试封闭性：不读取开发者本机的 backend/.env，环境变量一律显式设置。"""
    for key in _ENV_KEYS:
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setattr("app.main.load_env", lambda: [])


@pytest.fixture
def mk():
    def _w(text: str, start: float, end: float) -> Word:
        return Word(text=text, start=start, end=end)

    return _w


@pytest.fixture
def w(mk):
    return mk
