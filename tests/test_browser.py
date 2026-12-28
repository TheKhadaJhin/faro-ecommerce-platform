"""Exercise the compiled UI with Chromium against an isolated local app."""

from pathlib import Path
import os, subprocess, sys, time, socket, urllib.request
from playwright.sync_api import sync_playwright, expect
import pytest


@pytest.fixture(scope="module", params=["api", "pages"])
def browser(tmp_path_factory, request):
    root = Path(__file__).resolve().parents[1]
    assert (root / "web/dist/index.html").exists(), "Run npm run build in web/ first"
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    env = dict(
        os.environ,
        DATABASE_URL="sqlite:///" + str(tmp_path_factory.mktemp("ui") / "app.db"),
        FARO_ADMIN_PASSWORD="",
        FARO_HTTPS="0",
    )
    base = "http://127.0.0.1:" + str(port)
    pages = request.param == "pages"
    command = (
        [
            sys.executable,
            "-m",
            "http.server",
            str(port),
            "--bind",
            "127.0.0.1",
            "--directory",
            "docs",
        ]
        if pages
        else [sys.executable, "-m", "uvicorn", "api.main:app", "--port", str(port)]
    )
    server = subprocess.Popen(
        command,
        env=env,
        cwd=root,
    )
    try:
        for _ in range(100):
            try:
                urllib.request.urlopen(
                    base + ("/" if pages else "/health"), timeout=1
                ).close()
                break
            except OSError:
                time.sleep(0.1)
        with sync_playwright() as pw:
            b = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
            yield b, base
            b.close()
    finally:
        server.terminate()
        server.wait(timeout=10)


@pytest.fixture
def page(browser):
    b, url = browser
    p = b.new_page(viewport={"width": 1440, "height": 960}, locale="es-AR")
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("console", lambda e: errors.append(e.text) if e.type == "error" else None)
    p.on(
        "request",
        lambda req: (
            errors.append(req.url) if not req.url.startswith(url + "/") else None
        ),
    )
    p.set_default_timeout(5000)
    p.goto(url)
    expect(p.locator("h1")).to_have_text("Resumen de ventas")
    yield p
    p.close()
    assert not errors


def click(p, label):
    p.get_by_role("button", name=label, exact=True).click()


def test_checkout(page):
    p = page
    click(p, "Tienda")
    click(p, "Agregar Arco Studio")
    click(p, "Carrito (1)")
    opts = dict(delivery="shipping", profile="business", method="transfer")
    for k, v in opts.items():
        p.select_option("#" + k, v)
    for button in ["Sumar Arco Studio", "Quitar Arco Studio", "Sumar Arco Studio"]:
        control = p.get_by_role("button", name=button, exact=True)
        control.focus()
        p.keyboard.press("Enter")
        expect(control).to_be_focused()
    p.keyboard.press("Escape")
    expect(p.get_by_role("button", name="Carrito (2)", exact=True)).to_be_focused()
    click(p, "Carrito (2)")
    for k, v in opts.items():
        expect(p.locator("#" + k)).to_have_value(v)
    click(p, "Crear pedido")
    for option in ["Envío gratis", "Responsable inscripto", "Transferencia demo"]:
        expect(p.locator("dialog")).to_contain_text(option)
    click(p, "Simular aprobación")
    click(p, "Preparar pedido")
    click(p, "Marcar entregado")
    expect(p.locator("dialog .badge")).to_have_text("Entregado")
    click(p, "Ver pedidos")
    click(p, "Resumen")
    expect(p.locator("article strong").first).to_have_text("$ 7.198.700")
    p.reload()
    expect(p.locator("article strong").first).to_have_text("$ 7.198.700")
    click(p, "¿Reiniciar la demo?")
    click(p, "Confirmar")
    expect(p.locator("article strong").first).to_have_text("$ 7.073.700")


def test_import(page):
    p = page
    click(p, "Catálogo")
    click(p, "Importar Excel / CSV")
    p.fill("textarea", "sku;price;stock\nKB-01;50;4\nKB-01;40;7")
    click(p, "Validar y comparar")
    expect(p.locator("dialog")).to_contain_text("SKU repetido")
    expect(p.get_by_text("Aplicar lote")).to_have_count(0)
    click(p, "Usar ejemplo de 500")
    expect(p.locator("dialog")).to_contain_text("faro-500.xlsx")
    click(p, "Validar y comparar")
    expect(p.locator("dialog")).to_contain_text("491 altas")
    click(p, "Aplicar lote")
    expect(p.locator("main")).to_contain_text("500 productos")
    click(p, "Deshacer lote")
    click(p, "Confirmar")
    expect(p.locator("main")).to_contain_text("9 productos")


def test_filters_mobile_roles(page):
    p = page
    for width in (320, 390, 768, 1100, 1440):
        p.set_viewport_size({"width": width, "height": 844})
        for tab in ("Resumen", "Catálogo", "Tienda", "Pedidos", "Actividad"):
            click(p, tab)
            assert p.evaluate("document.documentElement.scrollWidth") <= width, (
                width,
                tab,
            )
    p.set_viewport_size({"width": 390, "height": 844})
    click(p, "Catálogo")
    p.fill("input[type=search]", "AU-05")
    click(p, "Editar AU-05")
    p.fill("[name=stock]", "14")
    click(p, "Guardar")
    expect(p.locator("dialog")).to_have_count(0)
    expect(p.locator(".catalog")).to_have_count(1)
    expect(p.locator(".catalog")).to_contain_text("14 u.")
    click(p, "Administrador")
    p.select_option("dialog select", "customer")
    click(p, "Entrar")
    expect(p.locator("nav button")).to_have_count(2)
    click(p, "EN")
    expect(p.locator("h1")).to_have_text("Store")
    click(p, "Customer")
    p.select_option("dialog select", "operator")
    click(p, "Sign in")
    click(p, "Catalog")
    expect(p.get_by_text("Import Excel / CSV")).to_have_count(0)


def test_collection_date(page):
    p = page
    p.locator("summary").click()
    before = p.locator("details b").all_inner_texts()
    click(p, "Pedidos")
    click(p, "Siguiente")
    p.locator(".order").filter(has_text="#1248").click()
    click(p, "Simular aprobación")
    click(p, "Ver pedidos")
    click(p, "Resumen")
    p.locator("summary").click()
    after = p.locator("details b").all_inner_texts()
    assert after[:-1] == before[:-1]
    assert after[-1] == "$ 1.345.500"
