import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import type { Item, Change } from "./shared";
const header = ["sku", "name", "category", "price", "stock"];
function fail(code = "format"): never {
  throw Error(code);
}
function xml(b: Uint8Array) {
  if (!b) fail();
  const str = strFromU8(b);
  if (/<!DOCTYPE/i.test(str)) fail();
  const d = new DOMParser().parseFromString(str, "application/xml");
  if (d.querySelector("parsererror")) fail();
  return d;
}
function workbook(bytes: Uint8Array) {
  let total = 0,
    count = 0;
  const z = unzipSync(bytes, {
    filter: (f) => {
      if (
        ++count > 80 ||
        (total += f.originalSize) > 6000000 ||
        /\.bin$/i.test(f.name)
      )
        fail();
      return /^xl\/(sharedStrings|workbook|worksheets\/sheet1)\.xml$/.test(
        f.name,
      );
    },
  });
  if (xml(z["xl/workbook.xml"]).querySelectorAll("sheet").length !== 1) fail();
  const shared = z["xl/sharedStrings.xml"]
    ? Array.from(
        xml(z["xl/sharedStrings.xml"]).querySelectorAll("si"),
        (x) => x.textContent || "",
      )
    : [];
  const rows = xml(z["xl/worksheets/sheet1.xml"]).querySelectorAll(
    "sheetData row",
  );
  if (rows.length > 501) fail("size");
  return Array.from(rows, (r, i) => {
    if (Number(r.getAttribute("r")) !== i + 1) fail();
    const values: string[] = [];
    for (const cell of r.querySelectorAll("c")) {
      const ref = cell.getAttribute("r") || "";
      if (!/^[A-E]\d+$/.test(ref) || cell.querySelector("f")) fail();
      const v = cell.querySelector("v")?.textContent || "";
      const type = cell.getAttribute("t");
      values[ref.charCodeAt(0) - 65] =
        type === "s"
          ? shared[Number(v)] || ""
          : type === "inlineStr"
            ? cell.querySelector("is")?.textContent || ""
            : v;
    }
    return values;
  });
}
export async function compare(
  file: File,
  products: Item[],
  reserved: (sku: string) => number,
): Promise<Change[]> {
  if (file.size > 1000000) fail("large");
  let rows: string[][];
  if (/\.xlsx$/i.test(file.name)) {
    try {
      rows = workbook(new Uint8Array(await file.arrayBuffer()));
    } catch (e) {
      fail((e as Error).message === "size" ? "size" : "format");
    }
  } else {
    const lines = (await file.text()).replace(/[\r\n]+$/, "").split(/\r?\n/);
    if (lines.length > 501) fail("size");
    const sep = lines[0].includes("\t")
      ? "\t"
      : lines[0].includes(";")
        ? ";"
        : ",";
    rows = lines.map((line) =>
      line.split(sep).map((s) => s.replace(/^"(.*)"$/, "$1")),
    );
  }
  if (rows.length < 2 || rows.length > 501) fail("size");
  const aliases: Record<string, string> = {
    nombre: "name",
    precio: "price",
    categoria: "category",
    categoría: "category",
  };
  const keys = rows
    .shift()!
    .map((s) => s.trim().toLowerCase())
    .map((s) => aliases[s] || s);
  if (![header.join(), "sku,price,stock"].includes(keys.join())) fail("header");
  const seen = new Set<string>();
  let size = products.length;
  return rows.map((r, i) => {
    const a = Object.fromEntries(keys.map((k, j) => [k, (r[j] || "").trim()]));
    const sku = a.sku.toUpperCase(),
      before = products.find((x) => x.sku === sku) || null;
    const name = a.name ?? before?.name ?? "",
      category = (a.category ?? before?.category ?? "").toLowerCase();
    const price = Number(a.price),
      stock = Number(a.stock);
    const error =
      r.length !== keys.length
        ? "columns"
        : !/^[A-Z0-9][A-Z0-9_-]{0,23}$/.test(sku)
          ? "sku"
          : seen.has(sku)
            ? "duplicate"
            : !before && keys.length === 3
              ? "unknown"
              : !/^[_\p{L}\p{N}][\p{L}\p{N}_ .,/()&+·″-]{0,79}$/u.test(name)
                ? "name"
                : !["keyboard", "display", "mouse", "audio"].includes(category)
                  ? "category"
                  : !/^\d{1,8}$/.test(a.price) || price < 1
                    ? "price"
                    : !/^\d{1,7}$/.test(a.stock) ||
                        stock + reserved(sku) > 9999999
                      ? "stock"
                      : !before && size >= 500
                        ? "capacity"
                        : undefined;
    seen.add(sku);
    if (!before && !error) size++;
    return {
      row: i + 2,
      before,
      sku: sku.slice(0, 24),
      error,
      after: error ? null : { sku, name, category, price, stock },
    };
  });
}
export async function download(fmt: string, products: Item[]) {
  const rows = [
    header,
    ...products.map((p) => [p.sku, p.name, p.category, p.price, p.stock]),
  ];
  let blob: Blob;
  if (fmt === "csv")
    blob = new Blob(
      ["\ufeff" + rows.map((row) => row.join(";")).join("\r\n")],
      { type: "text/csv" },
    );
  else {
    const z = unzipSync(
      new Uint8Array(await (await fetch("./faro-500.xlsx")).arrayBuffer()),
    );
    const key = "xl/worksheets/sheet1.xml";
    const data = rows
      .map(
        (row, i) =>
          '<row r="' +
          (i + 1) +
          '">' +
          row
            .map((v, j) => {
              const cell =
                '<c r="' + String.fromCharCode(65 + j) + (i + 1) + '"';
              return typeof v === "number"
                ? cell + "><v>" + v + "</v></c>"
                : cell +
                    ' t="inlineStr"><is><t>' +
                    v.replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
                    "</t></is></c>";
            })
            .join("") +
          "</row>",
      )
      .join("");
    z[key] = strToU8(
      strFromU8(z[key])
        .replace(
          /<sheetData>.*?<\/sheetData>/s,
          "<sheetData>" + data + "</sheetData>",
        )
        .replace("A1:E501", "A1:E" + rows.length),
    );
    blob = new Blob([new Uint8Array(zipSync(z))], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "faro." + fmt;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
}
