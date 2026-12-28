import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { api, Change, Diff, t, tr } from "./shared";
const sample =
  import.meta.env.MODE === "pages" ? "./faro-500.xlsx" : "/api/export/sample";
export function Importer({
  submit,
  busy,
}: {
  submit: (f: FormData) => void;
  busy: boolean;
}) {
  const [file, setFile] = useState<File>(),
    [text, setText] = useState(""),
    [rows, setRows] = useState<Change[]>([]),
    [error, setError] = useState(""),
    [waiting, setWaiting] = useState(false),
    [key, setKey] = useState(0);
  function body() {
    const d = new FormData();
    d.append("file", file || new File([text], "paste.csv"));
    return d;
  }
  function clear() {
    setRows([]);
    setError("");
  }
  async function preview() {
    clear();
    setWaiting(true);
    try {
      setRows(await api("preview", "POST", 0, body()));
    } catch (e) {
      setError(tr((e as Error).message));
    } finally {
      setWaiting(false);
    }
  }
  const invalid = rows.filter((x) => x.error);
  function report() {
    const url = URL.createObjectURL(
      new Blob(
        [
          "\ufeff" +
            t("fila;motivo", "row;reason") +
            "\r\n" +
            invalid.map((x) => x.row + ";" + tr(x.error!)).join("\r\n"),
        ],
        { type: "text/csv" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "faro-errors.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <p className="hint">
        {t(
          "Probá el ejemplo desde el catálogo inicial. Solo datos ficticios. Máximo 500 productos, 1 MB y una hoja. Precios y stock disponible en enteros.",
          "Try the example on the initial catalog. Fictional data only. Up to 500 products, 1 MB, one worksheet. Whole prices and available quantities.",
        )}
      </p>
      <fieldset disabled={busy || waiting}>
        <div className="actions">
          <a className="btn" href={sample} download="faro-500.xlsx">
            <Download />
            {t("Plantilla XLSX", "XLSX template")}
          </a>
          <button
            onClick={async () => {
              setWaiting(true);
              clear();
              try {
                const r = await fetch(sample);
                if (!r.ok) throw Error();
                setFile(new File([await r.blob()], "faro-500.xlsx"));
                setText("");
                setKey(key + 1);
              } catch {
                setError(tr("network"));
              } finally {
                setWaiting(false);
              }
            }}
          >
            <FileSpreadsheet />
            {t("Usar ejemplo de 500", "Use 500-row sample")}
          </button>
        </div>
        <label>
          {t("Archivo XLSX, CSV o TSV", "XLSX, CSV or TSV file")}
          <input
            key={key}
            type="file"
            accept=".xlsx,.csv,.tsv"
            onChange={(e) => {
              setFile(e.target.files?.[0]);
              setText("");
              clear();
            }}
          />
        </label>
        {file && <b>{file.name}</b>}
        <label>
          {t("O pegá columnas de Excel", "Or paste spreadsheet columns")}
          <textarea
            placeholder={"sku;price;stock\nKB-01;80000;24"}
            rows={3}
            value={text}
            onChange={(e) => {
              setFile(undefined);
              setKey(key + 1);
              setText(e.target.value);
              clear();
            }}
          />
        </label>
        <small>
          {t("Para nuevos productos", "For new products")}:
          sku;name;category;price;stock · audio / keyboard / display / mouse
        </small>
        <div className="actions mt-4">
          <button disabled={!file && !text} onClick={preview}>
            {t("Validar y comparar", "Validate and compare")}
          </button>
          {rows.length > 0 &&
            (invalid.length ? (
              <button onClick={report}>
                <Download />
                {t("Descargar errores", "Download errors")}
              </button>
            ) : (
              <button className="primary" onClick={() => submit(body())}>
                {t("Aplicar lote", "Apply batch")}
              </button>
            ))}
        </div>
      </fieldset>
      {waiting && <p role="status">…</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {rows.length > 0 && (
        <>
          <p className="hint" role="status">
            {rows.length} {t("filas", "rows")} ·{" "}
            {rows.filter((r) => !r.before && !r.error).length}{" "}
            {t("altas", "new")} · {invalid.length} {t("errores", "errors")} ·{" "}
            {t("Antes → después", "Before → after")}
          </p>
          <Diff rows={rows} />
        </>
      )}
    </>
  );
}
