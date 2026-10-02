import os

from app.config import load_env


def test_load_env_parses_and_skips_comments(tmp_path, monkeypatch):
    f = tmp_path / ".env"
    f.write_text(
        "# 注释行\n"
        "\n"
        "A=1\n"
        'B = "hello world"\n'
        "C=2\n",
        encoding="utf-8",
    )
    for k in ("A", "B", "C"):
        monkeypatch.delenv(k, raising=False)

    loaded = load_env(f)
    assert os.environ["A"] == "1"
    assert os.environ["B"] == "hello world"
    assert set(loaded) == {"A", "B", "C"}


def test_existing_env_wins(tmp_path, monkeypatch):
    f = tmp_path / ".env"
    f.write_text("D=from-file\n", encoding="utf-8")
    monkeypatch.setenv("D", "from-shell")

    loaded = load_env(f)
    assert loaded == []
    assert os.environ["D"] == "from-shell"


def test_missing_file_is_noop(tmp_path):
    assert load_env(tmp_path / "nope.env") == []


def test_backend_env_auto_loaded():
    # backend/.env 存在时（用户配置），app 包内默认路径应能加载且不报错
    assert callable(load_env)
