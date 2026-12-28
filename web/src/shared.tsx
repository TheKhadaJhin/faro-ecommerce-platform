import { ReactNode, useRef, useLayoutEffect } from "react";
import {
  X,
  Keyboard,
  Mouse,
  Monitor,
  Headphones,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
export type Item = {
  sku: string;
  name: string;
  price: number;
  stock: number;
  category: string;
};
export type Line = Item & { qty: number };
export type Choice = { delivery: string; profile: string; method: string };
export type Order = {
  number: number;
  created: string;
  paid: string | null;
  stage: string;
  lines: Line[];
  options: Choice;
  total: number;
};
export type Audit = {
  actor: string;
  at: string;
  action: string;
  target: string;
  count: number;
  revision: number;
};
export type Change = {
  sku: string;
  before: Item | null;
  after: Item | null;
  error?: string;
  row?: number;
};
export type State = {
  products: Item[];
  orders: Order[];
  role: string;
  version: number;
  protected: boolean;
  transitions: Record<string, string[]>;
  events: Audit[];
  undo: number | null;
  today: string;
};
export const icons = {
  audio: Headphones,
  keyboard: Keyboard,
  display: Monitor,
  mouse: Mouse,
};
export const cats = Object.keys(icons);
export const labels: Record<string, string[]> = {
  keyboard: ["Teclados", "Keyboards"],
  mouse: ["Mouse", "Mice"],
  display: ["Pantallas", "Displays"],
  audio: ["Audio", "Audio"],
  pending: ["Pendiente", "Pending"],
  paid: ["Pagado", "Paid"],
  packing: ["En preparación", "Packing"],
  delivered: ["Entregado", "Delivered"],
  cancelled: ["Cancelado", "Cancelled"],
  admin: ["Administrador", "Admin"],
  operator: ["Operador", "Operator"],
  customer: ["Cliente", "Customer"],
  pickup: ["Retiro", "Pickup"],
  shipping: ["Envío gratis", "Free shipping"],
  business: ["Responsable inscripto", "VAT registered"],
  personal: ["Consumidor final", "Individual"],
  card: ["Tarjeta demo", "Demo card"],
  transfer: ["Transferencia demo", "Demo transfer"],
  reset: ["Reinicio", "Reset"],
  edit: ["Edición", "Edit"],
  delete: ["Baja", "Removal"],
  add: ["Alta", "Addition"],
  role: ["Cambio de rol", "Role switch"],
  import: ["Importación", "Import"],
  undo: ["Reversión", "Undo"],
  large: ["Archivo mayor a 1 MB", "File exceeds 1 MB"],
  size: ["Se admiten de 1 a 500 filas", "Use 1–500 rows"],
  format: [
    "Formato inválido. Usá una sola hoja.",
    "Invalid format. Use one sheet.",
  ],
  header: [
    "Revisá los encabezados y el orden de las columnas.",
    "Check the column names and order.",
  ],
  columns: ["Cantidad de columnas incorrecta", "Wrong column count"],
  sku: ["SKU inválido", "Invalid SKU"],
  duplicate: ["SKU repetido", "Duplicate SKU"],
  unknown: [
    "Falta nombre y categoría para el alta",
    "New SKU needs name and category",
  ],
  name: ["Nombre inválido", "Invalid name"],
  category: ["Categoría inválida", "Invalid category"],
  price: ["Precio inválido", "Invalid price"],
  stock: [
    "Stock inválido, revisá reservas",
    "Invalid stock, check reservations",
  ],
  capacity: ["Máximo de 500 productos", "500 products maximum"],
  reserved: [
    "Hay pedidos pendientes con este producto",
    "Pending orders contain this product",
  ],
  denied: ["Revisá permisos y contraseña", "Check permissions and password"],
  expired: [
    "Sesión vencida. Recargá la página.",
    "Session expired. Reload the page.",
  ],
  stale: [
    "Hubo cambios en otra pestaña. Recargá la página.",
    "Data changed in another tab. Reload the page.",
  ],
  unavailable: ["Stock insuficiente", "Insufficient stock"],
  invalid: ["Revisá los datos ingresados", "Check your input"],
  transition: ["El pedido cambió de estado", "Order status changed"],
  network: [
    "No se pudo completar la operación. Recargá para verificar.",
    "Could not complete the action. Refresh to verify.",
  ],
};
let en = localStorage.getItem("faro-lang") === "en";
export function toggle() {
  en = !en;
  localStorage.setItem("faro-lang", en ? "en" : "es");
}
export const t = (es: string, eng: string) => (en ? eng : es);
export const tr = (k: string) => labels[k]?.[en ? 1 : 0] ?? k;
export const money = (n: number) =>
  "$ " + Math.round(n).toLocaleString(t("es-AR", "en-US"));
export const date = (iso: string) =>
  new Date(iso.slice(0, 10) + "T12:00Z").toLocaleDateString(
    t("es-AR", "en-US"),
    { day: "numeric", month: "short", timeZone: "UTC" },
  );
export function Product({ p }: { p: Item }) {
  const Icon = icons[p.category as keyof typeof icons];
  return (
    <div className="flex items-center gap-3">
      <span className={"icon " + p.category}>
        <Icon size={20} />
      </span>
      <div className="wrap-anywhere">
        <b>{p.name}</b>
        <small>
          {p.sku} · {tr(p.category)}
        </small>
      </div>
    </div>
  );
}
export function Pager({
  size,
  n,
  set,
}: {
  size: number;
  n: number;
  set: (i: number) => void;
}) {
  const count = Math.max(1, Math.ceil(size / 12));
  return (
    <div className="flex items-center justify-end gap-3 mt-4">
      <small>
        {size} {t("resultados", "results")}
      </small>
      <button
        disabled={!n}
        aria-label={t("Anterior", "Previous")}
        onClick={() => set(n - 1)}
      >
        <ChevronLeft />
      </button>
      {n + 1} / {count}
      <button
        aria-label={t("Siguiente", "Next")}
        disabled={n + 1 >= count}
        onClick={() => set(n + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  );
}
export function Modal({
  title,
  children,
  close,
  busy,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  busy: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      aria-labelledby="title"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="between">
        <h2 id="title">{title}</h2>
        <button
          aria-label={t("Cerrar", "Close")}
          onClick={close}
          disabled={busy}
        >
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export async function api(
  path: string,
  method = "GET",
  version = 0,
  data?: unknown,
) {
  if (import.meta.env.MODE === "pages")
    return (await import("./pages")).local(path, method, version, data);
  const file = data instanceof FormData;
  const res = await fetch("/api/" + path, {
    method,
    headers: {
      "X-Faro": "1",
      "X-Version": String(version),
      ...(!file ? { "Content-Type": "application/json" } : {}),
    },
    body: file ? data : JSON.stringify(data),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok)
    throw Error(
      typeof json.detail === "string"
        ? json.detail
        : res.status === 413
          ? "large"
          : "invalid",
    );
  return json;
}
export function Diff({ rows }: { rows: Change[] }) {
  const [n, set] = useState(0);
  const ordered = [...rows].sort(
    (a, b) => Number(!!b.error) - Number(!!a.error),
  );
  return (
    <>
      <div>
        {ordered.slice(n * 12, n * 12 + 12).map((r, i) => (
          <div className="between py-3 border-b border-slate-100" key={i}>
            <div className="wrap-anywhere">
              {r.row ? "#" + r.row + " · " : ""}
              <b>{r.sku}</b>
              <small>
                {[
                  ...new Set([r.before?.name, r.after?.name].filter(Boolean)),
                ].join(" → ")}
              </small>
              <small>
                {[
                  ...new Set(
                    [r.before?.category, r.after?.category].filter(Boolean),
                  ),
                ]
                  .map((x) => tr(x!))
                  .join(" → ")}
              </small>
            </div>
            {r.error ? (
              <span className="error">{tr(r.error)}</span>
            ) : (
              <div className="text-right">
                {r.before ? money(r.before.price) : "—"} →{" "}
                {r.after ? money(r.after.price) : "—"}
                <small>
                  Stock {r.before?.stock ?? "—"} → {r.after?.stock ?? "—"}
                </small>
              </div>
            )}
          </div>
        ))}
      </div>
      <Pager
        n={Math.min(n, Math.max(0, Math.ceil(rows.length / 12) - 1))}
        size={rows.length}
        set={set}
      />
    </>
  );
}
import { useState } from "react";
