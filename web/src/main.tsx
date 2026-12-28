import { createRoot } from "react-dom/client";
import { useState, useEffect, useRef } from "react";
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Store,
  History,
  RotateCcw,
  Languages,
  ArrowUpRight,
  ArrowRight,
  Search,
  Plus,
  Minus,
  Trash2,
  Upload,
  ShoppingCart,
  Check,
  UserRound,
  Download,
  Undo2,
  Mail,
  ChevronDown,
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/manrope";
import "./style.css";
import {
  State,
  t,
  tr,
  toggle,
  api,
  date,
  money,
  Order,
  Item,
  Choice,
  Change,
  Modal,
  Diff,
  Product,
  Pager,
  cats,
  icons,
} from "./shared";
import { Reports } from "./Reports";
import { Importer } from "./Import";

const pagesMode = import.meta.env.MODE === "pages";
const roles = ["admin", "operator", "customer"];
const defaults: Choice = {
  delivery: "pickup",
  profile: "personal",
  method: "card",
};
const blank: Item = {
  sku: "",
  name: "",
  category: "keyboard",
  price: 1,
  stock: 0,
};
type Pop =
  | "cart"
  | "product"
  | "file"
  | "order"
  | "reset"
  | "access"
  | "audit"
  | "undo"
  | "remove";
const act: Record<string, () => string> = {
  paid: () => t("Simular aprobación", "Approve test payment"),
  cancelled: () => t("Rechazar y liberar stock", "Reject and release stock"),
  packing: () => t("Preparar pedido", "Prepare order"),
  delivered: () => t("Marcar entregado", "Mark delivered"),
};
function App() {
  const [s, setS] = useState<State>(),
    [page, setPage] = useState(0),
    [pop, setPop] = useState<Pop>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [msg, setMsg] = useState(""),
    [lang, setLang] = useState(t("es", "en"));
  const [cart, setCart] = useState<Record<string, number>>({}),
    [opts, setOpts] = useState(defaults),
    [id, setId] = useState(0),
    [sku, setSku] = useState(""),
    [role, setRole] = useState(""),
    [diff, setDiff] = useState<Change[]>([]);
  const [q, setQ] = useState(""),
    [cat, setCat] = useState(""),
    [n, setN] = useState(0),
    [stage, setStage] = useState("");
  const nav = useRef<HTMLHeadingElement>(null);
  const open = (x?: Pop) => {
    setError("");
    setMsg("");
    setPop(x);
  };
  const tell = (e: unknown) =>
    setError(
      tr((e as Error).message) === (e as Error).message
        ? tr("network")
        : tr((e as Error).message),
    );
  function go(i: number) {
    setPage(i);
    open();
    setN(0);
    setStage("");
    setCat("");
    setQ("");
    window.scrollTo(0, 0);
    requestAnimationFrame(() => nav.current?.focus());
  }
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    api("session", "POST")
      .then(() => api("state"))
      .then((x) => {
        setS(x);
        if (x.role === "customer") setPage(3);
      })
      .catch(tell);
  }, []);
  useEffect(() => {
    if (!msg) return;
    const timer = setTimeout(() => setMsg(""), 3000);
    return () => clearTimeout(timer);
  }, [msg]);
  if (!s) return <div className="p-10">{error || "Faro…"}</div>;
  const data = s,
    admin = data.role === "admin",
    buyer = data.role === "customer";
  const pages = [
    t("Resumen", "Overview"),
    t("Catálogo", "Catalog"),
    t("Pedidos", "Orders"),
    t("Tienda", "Store"),
    t("Actividad", "Activity"),
  ];
  const available = (i: number) => !buyer || [2, 3].includes(i);
  const current = data.products.find((p) => p.sku === sku) || blank;
  const order = data.orders.find((o) => o.number === id);
  const qty = Object.values(cart).reduce((a, b) => a + b, 0);
  const lines = data.products.filter((p) => cart[p.sku]);
  const titles = {
    cart: t("Tu carrito", "Your cart"),
    product: sku
      ? t("Editar producto", "Edit product")
      : t("Nuevo producto", "New product"),
    file: t("Importación masiva", "Bulk import"),
    order: t("Pedido", "Order") + " #" + id,
    reset: t("¿Reiniciar la demo?", "Reset demo?"),
    access: t("Acceso de demostración", "Demo access"),
    audit: t("Movimientos de stock", "Stock movements"),
    undo: t("¿Deshacer el lote?", "Undo batch?"),
    remove: t("¿Eliminar producto?", "Remove product?"),
  };
  async function write(path: string, body?: unknown, method = "POST") {
    if (busy) return;
    if (
      qty &&
      (path === "import" ||
        path.startsWith("undo/") ||
        path.startsWith("product/"))
    ) {
      setError(
        t(
          "Completá o vaciá el carrito antes de modificar el catálogo en bloque o eliminar productos.",
          "Place or empty your cart before batch edits or deletions.",
        ),
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await api(path, method, data.version, body);
      const fresh: State = await api("state");
      setS(fresh);
      if (path === "orders" || path === "reset" || path === "role") {
        setCart({});
        setOpts(defaults);
      } else {
        const next = { ...cart };
        for (const k of Object.keys(next)) {
          const p = fresh.products.find((p) => p.sku === k);
          if (!p || !p.stock) delete next[k];
          else next[k] = Math.min(p.stock, next[k]);
        }
        setCart(next);
      }
      if (path === "role" || path === "reset") {
        go(fresh.role === "customer" ? 3 : 0);
        return;
      }
      if (result.number) {
        setId(result.number);
        open("order");
      } else {
        open();
        setMsg(
          path === "import"
            ? result.count + t(" productos procesados", " products processed")
            : t("Cambios guardados", "Changes saved"),
        );
      }
    } catch (e) {
      tell(e);
    } finally {
      setBusy(false);
    }
  }
  function change(p: Item, delta: number) {
    const v = Math.min(p.stock, Math.max(0, (cart[p.sku] || 0) + delta)),
      next = { ...cart };
    if (v) next[p.sku] = v;
    else delete next[p.sku];
    setCart(next);
    if (!pop) setMsg(t("Agregado al carrito", "Added to cart"));
    if (!Object.keys(next).length) setOpts(defaults);
  }
  const filtered = data.products.filter(
    (p) =>
      (!cat || (cat === "low" ? p.stock <= 5 : p.category === cat)) &&
      (p.name + " " + p.sku).toLowerCase().includes(q.toLowerCase()),
  );
  const orders = data.orders.filter((o) => !stage || o.stage === stage);
  const count =
    page === 2
      ? orders.length
      : page === 4
        ? data.events.length
        : filtered.length;
  const pos = Math.max(0, Math.min(n, Math.ceil(count / 12) - 1));
  const slice = <T,>(a: T[]) => a.slice(pos * 12, pos * 12 + 12);
  const pager = (
    <Pager
      size={count}
      set={(i) => {
        setN(i);
        window.scrollTo(0, 0);
      }}
      n={pos}
    />
  );
  function orderList(list: Order[]) {
    return (
      <div className="mt-2">
        {!list.length && (
          <p className="hint">{t("Sin pedidos", "No orders")}</p>
        )}
        {list.map((o) => (
          <button
            className="order"
            key={o.number}
            onClick={() => {
              setId(o.number);
              open("order");
            }}
          >
            <b>#{o.number}</b>
            <small>{date(o.created)}</small>
            <span className="truncate">
              {o.lines[0].name}
              {o.lines.length > 1 ? " +" + (o.lines.length - 1) : ""}
            </span>
            <span className={"badge " + o.stage}>{tr(o.stage)}</span>
            <b>{money(o.total)}</b>
            <ArrowRight />
          </button>
        ))}
      </div>
    );
  }
  const mark = (
    <div className="brand">
      <svg width="36" height="36" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="10" fill="#c5f688" />
        <path fill="#133531" d="m6 25 10-20 10 20-10-5z" />
      </svg>
      faro
    </div>
  );
  const status = (o: Order) => (
    <span className={"badge " + o.stage}>{tr(o.stage)}</span>
  );
  const cartButton = (
    <button className="primary" onClick={() => open("cart")}>
      <ShoppingCart />
      {t("Carrito", "Cart")} ({qty})
    </button>
  );
  return (
    <div className="shell">
      <aside>
        {mark}
        <small className="caption">
          {t("Espacio de trabajo", "Workspace")}
        </small>
        <nav>
          {[LayoutDashboard, Package, ShoppingBag, Store, History].map(
            (Icon, i) =>
              available(i) && (
                <button
                  key={i}
                  aria-current={i === page ? "page" : undefined}
                  onClick={() => go(i)}
                >
                  <Icon />
                  {pages[i]}
                </button>
              ),
          )}
        </nav>
        <div className="bottom">
          <div className="demo">
            <span className="live" />{" "}
            {t("Entorno de prueba", "Demo environment")}
            <small>
              {t(
                "Datos ficticios. Sin cobros reales.",
                "Sample data. No real charges.",
              )}
            </small>
          </div>
          <div className="flex gap-3 items-center">
            <span className="avatar">MF</span>
            <div>
              Mario Fuentes<small>Portfolio · v2.0</small>
            </div>
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        <header>
          <div className="crumb">
            Faro &nbsp; / &nbsp; <b>{pages[page]}</b>
          </div>
          <div className="actions">
            {admin && (
              <button
                title={titles.reset}
                aria-label={titles.reset}
                onClick={() => open("reset")}
              >
                <RotateCcw />
              </button>
            )}
            <button
              onClick={() => {
                toggle();
                setLang(t("es", "en"));
                setMsg("");
              }}
            >
              <Languages />
              {t("EN", "ES")}
            </button>
            <button
              onClick={() => {
                setRole(data.role);
                open("access");
              }}
            >
              <UserRound />
              {tr(data.role)}
              <ChevronDown />
            </button>
          </div>
        </header>
        <main>
          <div className="mobile-demo">
            <span className="live" />{" "}
            {t("Demo · Sin cobros reales", "Demo · No real charges")}
          </div>
          {pagesMode && page === 0 && (
            <div className="tourbar">
              <span>
                <b>Faro · Mario Fuentes</b>{" "}
                {t(
                  "Probá importar 500 productos o crear un pedido. Los cambios quedan en esta pestaña.",
                  "Try importing 500 products or placing an order. Changes stay in this tab.",
                )}
              </span>
              <div>
                <button onClick={() => go(3)}>
                  {t("Probar tienda", "Try store")} <ArrowRight size={15} />
                </button>
                <a href="./tour.html">{t("Recorrido", "Tour")}</a>
                <a
                  href="https://github.com/TheKhadaJhin/faro-ecommerce-platform"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  GitHub
                </a>
              </div>
            </div>
          )}
          <h2 ref={nav} tabIndex={-1} className="sr-only">
            {pages[page]}
          </h2>
          {error && !pop && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {page === 0 && (
            <>
              <Reports
                s={data}
                low={() => {
                  go(1);
                  setCat("low");
                }}
              />
              <article>
                <div className="between">
                  <h2>{t("Últimos pedidos", "Recent orders")}</h2>
                  <button className="link" onClick={() => go(2)}>
                    {t("Ver todos", "View all")} <ArrowUpRight />
                  </button>
                </div>
                {orderList(data.orders.slice(0, 5))}
              </article>
            </>
          )}
          {page === 2 && (
            <>
              <div className="between mb-5">
                <h1>{pages[2]}</h1>
                <button className="primary" onClick={() => go(3)}>
                  <Plus />
                  {t("Nuevo pedido", "New order")}
                </button>
              </div>
              <article>
                <select
                  aria-label={t("Estado", "Status")}
                  value={stage}
                  onChange={(e) => {
                    setStage(e.target.value);
                    setN(0);
                  }}
                >
                  <option value="">
                    {t("Todos los estados", "All statuses")}
                  </option>
                  {Object.keys(data.transitions).map((x) => (
                    <option key={x} value={x}>
                      {tr(x)}
                    </option>
                  ))}
                </select>
                {orderList(slice(orders))}
                {pager}
              </article>
            </>
          )}
          {[1, 3].includes(page) && (
            <>
              <div className="between mb-5">
                <div>
                  <h1>{pages[page]}</h1>
                  <small>
                    {data.products.length} {t("productos", "products")} · ARS
                  </small>
                </div>
                {page === 3 ? (
                  cartButton
                ) : (
                  <div className="actions">
                    {admin && (
                      <>
                        <button
                          onClick={() => {
                            setSku("");
                            open("product");
                          }}
                        >
                          <Plus />
                          {t("Nuevo", "New")}
                        </button>
                        <button
                          className="primary"
                          onClick={() => open("file")}
                        >
                          <Upload />
                          {t("Importar Excel / CSV", "Import Excel / CSV")}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
              {page === 1 && (
                <div className="actions mb-4">
                  {["xlsx", "csv"].map((fmt) => (
                    <a
                      className="btn"
                      key={fmt}
                      href={pagesMode ? "#download" : "/api/export/" + fmt}
                      onClick={
                        pagesMode
                          ? async (e) => {
                              e.preventDefault();
                              try {
                                await (
                                  await import("./pagesSheets")
                                ).download(fmt, data.products);
                              } catch (e) {
                                tell(e);
                              }
                            }
                          : undefined
                      }
                    >
                      <Download />
                      {fmt.toUpperCase()}
                    </a>
                  ))}
                  {data.undo && (
                    <button onClick={() => open("undo")}>
                      <Undo2 />
                      {t("Deshacer lote", "Undo batch")}
                    </button>
                  )}
                </div>
              )}
              <div className="actions mb-4">
                <div className="search grow">
                  <Search />
                  <input
                    type="search"
                    aria-label={t("Buscar", "Search")}
                    placeholder={t("Nombre o SKU", "Name or SKU")}
                    value={q}
                    onChange={(e) => {
                      setQ(e.target.value);
                      setN(0);
                    }}
                  />
                </div>
                <select
                  aria-label={t("Categoría", "Category")}
                  value={cat}
                  onChange={(e) => {
                    setCat(e.target.value);
                    setN(0);
                  }}
                >
                  <option value="">
                    {t("Todas las categorías", "All categories")}
                  </option>
                  {cats.map((c) => (
                    <option key={c} value={c}>
                      {tr(c)}
                    </option>
                  ))}
                  <option value="low">
                    {t("Stock bajo", "Low stock")} (≤ 5)
                  </option>
                </select>
              </div>
              {page === 1 ? (
                <article>
                  {slice(filtered).map((p) => (
                    <div key={p.sku} className="catalog">
                      <Product p={p} />
                      <b>{money(p.price)}</b>
                      <span
                        className={
                          "badge " + (p.stock <= 5 ? "pending" : "paid")
                        }
                      >
                        {p.stock} u.
                      </span>
                      {admin && (
                        <button
                          aria-label={t("Editar ", "Edit ") + p.sku}
                          onClick={() => {
                            setSku(p.sku);
                            open("product");
                          }}
                        >
                          {t("Editar", "Edit")}
                        </button>
                      )}
                    </div>
                  ))}
                </article>
              ) : (
                <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {slice(filtered).map((p) => {
                    const Icon = icons[p.category as keyof typeof icons];
                    return (
                      <article key={p.sku}>
                        <div className={"art " + p.category}>
                          <Icon size={80} strokeWidth={1.25} />
                        </div>
                        <small>
                          {tr(p.category)} · {p.sku} · {p.stock} u.
                        </small>
                        <h2 className="wrap-anywhere">{p.name}</h2>
                        <div className="between mt-4">
                          <b>{money(p.price)}</b>
                          <button
                            aria-label={t("Agregar ", "Add ") + p.name}
                            disabled={(cart[p.sku] || 0) >= p.stock}
                            onClick={() => change(p, 1)}
                          >
                            <Plus />
                            {p.stock
                              ? t("Agregar", "Add")
                              : t("Agotado", "Sold out")}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
              {pager}
            </>
          )}
          {page === 4 && (
            <>
              <h1>{pages[4]}</h1>
              <p className="mb-5">
                {t(
                  "Últimos 100 eventos · Los avisos se simulan sin enviar correos.",
                  "Last 100 events · Notifications are simulated. No emails are sent.",
                )}
              </p>
              <article>
                {slice(data.events).map((e) => (
                  <div
                    className="between py-3 border-b border-gray-100"
                    key={e.revision}
                  >
                    <div>
                      <b>
                        {tr(e.action)} · {tr(e.target)}
                      </b>
                      <small>
                        {tr(e.actor)} · {new Date(e.at).toLocaleString(lang)}
                      </small>
                    </div>
                    {e.action in data.transitions && (
                      <span className="badge">
                        <Mail size={14} />{" "}
                        {t("Aviso simulado", "Mock notification")}
                      </span>
                    )}
                    {e.count > 0 && (
                      <button
                        onClick={async () => {
                          try {
                            setDiff(await api("events/" + e.revision));
                            open("audit");
                          } catch (err) {
                            tell(err);
                          }
                        }}
                      >
                        {t("Movimientos", "Changes")} ({e.count})
                      </button>
                    )}
                  </div>
                ))}
                {!data.events.length && (
                  <p>
                    {t(
                      "Importá productos o creá un pedido para comenzar.",
                      "Import products or place an order to begin.",
                    )}
                  </p>
                )}
                {pager}
              </article>
            </>
          )}
        </main>
      </div>
      {pop && (
        <Modal key={pop} title={titles[pop]} busy={busy} close={() => open()}>
          {pop === "file" && (
            <Importer busy={busy} submit={(form) => write("import", form)} />
          )}
          {pop === "audit" && <Diff rows={diff} />}
          {pop === "access" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                write("role", {
                  role,
                  password: new FormData(e.currentTarget).get("password") || "",
                });
              }}
            >
              <p className="hint">
                {pagesMode
                  ? t(
                      "Roles simulados en esta pestaña. Al cambiar de rol se vacía el carrito.",
                      "Simulated roles in this tab. Switching roles clears your cart.",
                    )
                  : t(
                      "Sesión privada de 24 h. Al cambiar de perfil se vacía el carrito.",
                      "Private 24-hour session. Switching profiles clears the cart.",
                    )}
              </p>
              <label>
                {t("Perfil", "Role")}
                <select value={role} onChange={(e) => setRole(e.target.value)}>
                  {roles.map((r) => (
                    <option key={r} value={r}>
                      {tr(r)}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                {role === "admin"
                  ? t(
                      "Catálogo, importación, pedidos y reportes.",
                      "Catalog, imports, orders and reports.",
                    )
                  : role === "operator"
                    ? t(
                        "Consultas, exportación y preparación de pedidos.",
                        "View, export and fulfill orders.",
                      )
                    : t(
                        "Compras de esta sesión y pagos de prueba.",
                        "Session purchases and test payments.",
                      )}
              </p>
              {data.protected && role !== "customer" && (
                <label>
                  {t("Contraseña", "Password")}
                  <input
                    name="password"
                    type="password"
                    required
                    autoComplete="current-password"
                  />
                </label>
              )}
              <button className="primary mt-4" disabled={busy}>
                {t("Entrar", "Sign in")}
              </button>
            </form>
          )}
          {pop === "product" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const obj = Object.fromEntries(new FormData(e.currentTarget));
                const key = String(obj.sku).trim().toUpperCase();
                if (!sku && data.products.some((x) => x.sku === key)) {
                  setError(tr("duplicate"));
                  return;
                }
                if (+obj.stock < (cart[key] || 0)) {
                  setError(tr("unavailable"));
                  return;
                }
                write(
                  "product",
                  { ...obj, price: +obj.price, stock: +obj.stock },
                  "PUT",
                );
              }}
            >
              <label>
                SKU
                <input
                  required
                  maxLength={24}
                  name="sku"
                  defaultValue={current.sku}
                  readOnly={!!sku}
                />
              </label>
              <label>
                {t("Nombre", "Name")}
                <input
                  required
                  name="name"
                  maxLength={80}
                  defaultValue={current.name}
                />
              </label>
              <label>
                {t("Categoría", "Category")}
                <select name="category" defaultValue={current.category}>
                  {cats.map((c) => (
                    <option key={c} value={c}>
                      {tr(c)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Precio", "Price")} · ARS
                <input
                  type="number"
                  name="price"
                  defaultValue={current.price}
                  required
                  min="1"
                  max="99999999"
                />
              </label>
              <label>
                Stock
                <input
                  type="number"
                  name="stock"
                  defaultValue={current.stock}
                  required
                  min="0"
                  max="9999999"
                />
              </label>
              <div className="between mt-5">
                <button className="primary" disabled={busy}>
                  {t("Guardar", "Save")}
                </button>
                {sku && (
                  <button type="button" onClick={() => open("remove")}>
                    <Trash2 />
                    {t("Eliminar", "Delete")}
                  </button>
                )}
              </div>
            </form>
          )}
          {["reset", "remove", "undo"].includes(pop) && (
            <>
              <p className="hint">
                {pop === "reset"
                  ? t(
                      "Se borrarán los pedidos, cambios y registros de tu sesión.",
                      "Session orders, changes and logs will be erased.",
                    )
                  : pop === "remove"
                    ? current.name
                    : t(
                        "Se recuperará el catálogo anterior a la última importación.",
                        "Restore the catalog from before the last batch.",
                      )}
              </p>
              <button
                disabled={busy}
                className="primary"
                onClick={() =>
                  pop === "remove"
                    ? write("product/" + sku, undefined, "DELETE")
                    : write(pop === "reset" ? "reset" : "undo/" + data.undo)
                }
              >
                {t("Confirmar", "Confirm")}
              </button>
            </>
          )}
          {pop === "cart" &&
            (!qty ? (
              <p>{t("El carrito está vacío", "Your cart is empty")}</p>
            ) : (
              <>
                {lines.map((p) => (
                  <div className="between py-3" key={p.sku}>
                    <Product p={p} />
                    <div className="actions">
                      <button
                        aria-label={t("Quitar ", "Remove ") + p.name}
                        onClick={() => change(p, -1)}
                      >
                        <Minus />
                      </button>
                      {cart[p.sku]}
                      <button
                        aria-label={t("Sumar ", "Increase ") + p.name}
                        disabled={cart[p.sku] >= p.stock}
                        onClick={() => change(p, 1)}
                      >
                        <Plus />
                      </button>
                      <b>{money(p.price * cart[p.sku])}</b>
                    </div>
                  </div>
                ))}
                {(["delivery", "profile", "method"] as const).map((k, i) => (
                  <label key={k}>
                    {
                      [
                        t("Entrega", "Delivery"),
                        t("Perfil fiscal", "Tax profile"),
                        t("Pago simulado", "Test payment"),
                      ][i]
                    }
                    <select
                      id={k}
                      value={opts[k]}
                      onChange={(e) =>
                        setOpts({ ...opts, [k]: e.target.value })
                      }
                    >
                      {[
                        ["pickup", "shipping"],
                        ["personal", "business"],
                        ["card", "transfer"],
                      ][i].map((v) => (
                        <option key={v} value={v}>
                          {tr(v)}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <div className="between mt-5">
                  <button
                    onClick={() => {
                      setCart({});
                      setOpts(defaults);
                    }}
                  >
                    {t("Vaciar carrito", "Empty cart")}
                  </button>
                  <b>
                    Total{" "}
                    {money(
                      lines.reduce((v, p) => v + p.price * cart[p.sku], 0),
                    )}
                  </b>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => write("orders", { cart, ...opts })}
                  >
                    {t("Crear pedido", "Place order")}
                  </button>
                </div>
              </>
            ))}
          {pop === "order" && order && (
            <>
              <div className="between my-4">
                {status(order)}
                <small>
                  {date(order.created)} · {t("Cobro", "Payment")}:{" "}
                  {order.paid ? date(order.paid) : "—"}
                </small>
              </div>
              <p>{Object.values(order.options).map(tr).join(" · ")}</p>
              {order.lines.map((x) => (
                <div key={x.sku} className="between py-3">
                  <Product p={x} />
                  <b>
                    {x.qty} × {money(x.price)}
                  </b>
                </div>
              ))}
              <h2>Total {money(order.total)}</h2>
              <p className="hint">
                {t(
                  "Simulación sin cobros ni envíos reales.",
                  "Simulation only. No real charges or shipments.",
                )}
              </p>
              <div className="actions">
                {data.transitions[order.stage].map(
                  (k) =>
                    (!buyer || order.stage === "pending") && (
                      <button
                        key={k}
                        disabled={busy}
                        className={k === "cancelled" ? "" : "primary"}
                        onClick={() => write("orders/" + id + "/" + k)}
                      >
                        {act[k]()}
                      </button>
                    ),
                )}
                <button onClick={() => go(2)}>
                  {t("Ver pedidos", "View orders")}
                </button>
              </div>
            </>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </Modal>
      )}
      {msg && (
        <div className="toast" role="status">
          <Check />
          {msg}
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
