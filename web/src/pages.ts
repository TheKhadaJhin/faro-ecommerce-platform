// GitHub Pages only. Never send a visitor's data to a service.
import type { State, Change, Choice, Item } from "./shared";
import { compare } from "./pagesSheets";
type Demo = State & { history: Record<number, Change[]> };
const key = "faro-demo-v2";
const day = (offset = 0) =>
  new Date(Date.now() - 10800000 + offset * 86400000)
    .toISOString()
    .slice(0, 10);
async function initial(): Promise<Demo> {
  const data: State = await (await fetch("./sample.json")).json();
  const shift = Math.round(
    (Date.parse(day()) - Date.parse(data.today)) / 86400000,
  );
  const move = (v: string) =>
    new Date(Date.parse(v) + shift * 86400000).toISOString().slice(0, 10);
  for (const order of data.orders) {
    order.created = move(order.created);
    if (order.paid) order.paid = move(order.paid);
  }
  return { ...data, today: day(), history: {} };
}
let current: Demo;
function reject(reason: string): never {
  throw Error(reason);
}
export async function local(
  path: string,
  method: string,
  version: number,
  body: unknown,
) {
  if (path === "session") {
    try {
      current = JSON.parse(sessionStorage.getItem(key) || "null");
    } catch {}
    if (!current || current.today !== day()) current = await initial();
    return { role: current.role };
  }
  let s = structuredClone(current);
  const [route, id, stage] = path.split("/");
  if (route === "state") {
    const { history, ...view } = s;
    if (view.role !== "admin") view.undo = null;
    if (view.role === "customer") {
      view.orders = view.orders.filter((o) => o.number > 1260);
      view.events = [];
    }
    return view;
  }
  if (route === "events") return s.history[+id] || [];
  const reserved = (k: string) =>
    s.orders
      .filter((o) => o.stage === "pending")
      .flatMap((o) => o.lines)
      .reduce((n, l) => n + (l.sku === k ? l.qty : 0), 0);
  if (route === "preview")
    return compare(
      (body as FormData).get("file") as File,
      s.products,
      reserved,
    );
  if (version !== s.version) reject("stale");
  let changes: Change[] = [],
    action = route,
    target = id || "Faro",
    result: { number?: number; count?: number } = {};
  const product = (k: string) =>
    s.products.find((p) => p.sku === k) || reject("unavailable");
  if (
    ["import", "product", "undo", "reset"].includes(route) &&
    s.role !== "admin"
  )
    reject("denied");
  switch (route) {
    case "role":
      s.role = (body as { role: string }).role;
      target = s.role;
      break;
    case "reset":
      s = await initial();
      s.version = version;
      break;
    case "product": {
      if (method === "DELETE") {
        if (reserved(id)) reject("reserved");
        changes = [{ sku: id, before: product(id), after: null }];
        action = "delete";
      } else {
        const p = body as Item;
        const text =
          "sku;name;category;price;stock\n" +
          [p.sku, p.name, p.category, p.price, p.stock].join(";");
        if (/[;\r\n"]/.test(p.name + p.sku)) reject("invalid");
        changes = await compare(
          new File([text], "p.csv"),
          s.products,
          reserved,
        );
        if (changes.length !== 1) reject("invalid");
        target = changes[0].sku;
        action = changes[0].before ? "edit" : "add";
      }
      break;
    }
    case "import":
      changes = await compare(
        (body as FormData).get("file") as File,
        s.products,
        reserved,
      );
      target = String(changes.length);
      result.count = changes.length;
      break;
    case "undo":
      if (s.undo !== Number(id)) reject("stale");
      changes = s.history[+id].map((c) => ({
        ...c,
        before: c.after,
        after: c.before,
      }));
      break;
    case "orders": {
      if (!id) {
        const { cart, ...options } = body as Choice & {
          cart: Record<string, number>;
        };
        const lines = Object.entries(cart).map(([sku, qty]) => {
          const before = product(sku);
          if (!Number.isSafeInteger(qty) || qty < 1 || qty > before.stock)
            reject("unavailable");
          changes.push({
            sku,
            before,
            after: { ...before, stock: before.stock - qty },
          });
          return { ...before, qty };
        });
        if (!lines.length) reject("invalid");
        const number = s.orders[0].number + 1;
        s.orders.unshift({
          number,
          created: day(),
          paid: null,
          stage: "pending",
          lines,
          options,
          total: lines.reduce((n, l) => n + l.price * l.qty, 0),
        });
        target = String(number);
        action = "pending";
        result.number = number;
      } else {
        const order =
          s.orders.find((o) => o.number === Number(id)) || reject("transition");
        if (!s.transitions[order.stage].includes(stage)) reject("transition");
        if (
          s.role === "customer" &&
          (order.number <= 1260 || !["paid", "cancelled"].includes(stage))
        )
          reject("denied");
        order.stage = stage;
        action = stage;
        result.number = order.number;
        if (stage === "paid") order.paid = day();
        if (stage === "cancelled")
          for (const { sku, qty } of order.lines) {
            const before = product(sku);
            changes.push({
              before,
              sku,
              after: { ...before, stock: before.stock + qty },
            });
          }
      }
      break;
    }
    default:
      reject("invalid");
  }
  const items = new Map(s.products.map((p) => [p.sku, p]));
  for (const c of changes) {
    if (c.error) reject(c.error);
    if (c.after) items.set(c.sku, c.after);
    else items.delete(c.sku);
  }
  if (current.version !== version) reject("stale");
  s.products = Array.from(items.values()).sort((a, b) =>
    a.sku.localeCompare(b.sku),
  );
  s.version++;
  if (action !== "role") s.undo = action === "import" ? s.version : null;
  s.history[s.version] = changes;
  s.events.unshift({
    revision: s.version,
    actor: s.role,
    action,
    target,
    count: changes.length,
    at: new Date().toISOString(),
  });
  while (s.events.length > 100) delete s.history[s.events.pop()!.revision];
  current = s;
  try {
    sessionStorage.setItem(key, JSON.stringify(s));
  } catch {
    try {
      sessionStorage.removeItem(key);
    } catch {}
  }
  return result;
}
