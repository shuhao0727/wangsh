import app.core.config as config_mod
from app.core.config import Settings
from app.core.config._base import PROJECT_ROOT


def _prod_required_kwargs() -> dict:
    return {
        "SECRET_KEY": "x" * 32,
        "POSTGRES_PASSWORD": "test-pg-password",
        "SUPER_ADMIN_PASSWORD": "admin-password",
        "AGENT_API_KEY_ENCRYPTION_KEY": "MDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDA=",
    }


def test_typst_pdf_dir_defaults_to_dev_outside_docker(monkeypatch) -> None:
    monkeypatch.setattr(config_mod.os.path, "exists", lambda _p: False)
    s = Settings(
        _env_file=None,
        DEPLOYMENT_ENV="development",
        DEBUG=True,
        TYPST_PDF_STORAGE_DIR="/app/data/typst_pdfs",
    )
    assert s.TYPST_PDF_STORAGE_DIR == str(PROJECT_ROOT / "data" / "dev" / "typst_pdfs")


def test_typst_pdf_dir_defaults_to_prod_data_outside_docker(monkeypatch) -> None:
    monkeypatch.setattr(config_mod.os.path, "exists", lambda _p: False)
    s = Settings(
        _env_file=None,
        DEPLOYMENT_ENV="production",
        DEBUG=False,
        TYPST_PDF_STORAGE_DIR="/app/data/typst_pdfs",
        **_prod_required_kwargs(),
    )
    assert s.TYPST_PDF_STORAGE_DIR == str(PROJECT_ROOT / "data" / "typst_pdfs")


def test_typst_pdf_dir_uses_container_path_in_docker(monkeypatch) -> None:
    monkeypatch.setattr(config_mod.os.path, "exists", lambda _p: False)
    s = Settings(
        _env_file=None,
        DEPLOYMENT_ENV="docker",
        DEBUG=True,
        TYPST_PDF_STORAGE_DIR="",
    )
    assert s.TYPST_PDF_STORAGE_DIR == "/app/data/typst_pdfs"


def test_typst_pdf_dir_preserves_explicit_host_override(monkeypatch, tmp_path) -> None:
    monkeypatch.setattr(config_mod.os.path, "exists", lambda _p: False)
    custom_dir = str(tmp_path / "custom_pdfs")
    s = Settings(
        _env_file=None,
        DEPLOYMENT_ENV="development",
        DEBUG=True,
        TYPST_PDF_STORAGE_DIR=custom_dir,
    )
    assert s.TYPST_PDF_STORAGE_DIR == custom_dir
