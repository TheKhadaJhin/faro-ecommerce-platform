import { useState } from "react";
import {
  Banknote,
  PackageCheck,
  Receipt,
  Boxes,
  ArrowUpRight,
} from "lucide-react";
import { State, t, tr, date, money, cats } from "./shared";
const colors = ["#12816e", "#abde64", "#7e95e9", "#ffb671"];
export function Reports({ s, low }: { s: State; low: () => void }) {
  const [d, setD] = useState(7),
    [hover, setHover] = useState<number | null>(null);
  const days = Array.from({ length: d }, (_, i) =>
    new Date(Date.parse(s.today) - (d - 1 - i) * 86400000)
      .toISOString()
      .slice(0, 10),
  );
  const paid = s.orders.filter((o) => o.paid && days.includes(o.paid));
  const amounts = days.map((x) =>
    paid.reduce((v, o) => v + (o.paid === x ? o.total : 0), 0),
  );
  const total = amounts.reduce((a, b) => a + b, 0),
    products = paid.flatMap((o) => o.lines);
  const parts = cats.map(
    (c) =>
      (products.reduce(
        (a, b) => a + (b.category === c ? b.qty * b.price : 0),
        0,
      ) /
        (total || 1)) *
      100,
  );
  const limit = Math.max(1, Math.ceil(Math.max(...amounts) / 400000)) * 400000;
  const points = amounts.map((v, i) => [
    70 + (500 * i) / (d - 1),
    188 - (163 * v) / limit,
  ]);
  const cards = [
    [t("Ventas cobradas", "Collected sales"), money(total), Banknote],
    [t("Pedidos pagos", "Paid orders"), paid.length, PackageCheck],
    [
      t("Ticket promedio", "Average order"),
      money(total / (paid.length || 1)),
      Receipt,
    ],
    [
      t("Stock bajo", "Low stock"),
      s.products.filter((p) => p.stock <= 5).length,
      Boxes,
    ],
  ] as const;
  return (
    <>
      <div className="between mb-5">
        <div>
          <h1>{t("Resumen de ventas", "Sales overview")}</h1>
          <small>
            {t("Por fecha de cobro", "By payment date")} · {date(days[0])} –{" "}
            {date(s.today)} · ARS
          </small>
        </div>
        <div className="period">
          {[7, 14, 30].map((x) => (
            <button
              aria-pressed={d === x}
              key={x}
              onClick={() => {
                setD(x);
                setHover(null);
              }}
            >
              {x} {t("días", "days")}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 mb-4">
        {cards.map(([label, v, Icon], i) => (
          <article key={label} className={"metric " + (!i ? "hero" : "")}>
            <div className="between">
              <span>{label}</span>
              <Icon size={19} />
            </div>
            <strong>{v}</strong>
            {i === 3 ? (
              <button className="link" onClick={low}>
                {t("Ver productos", "View products")} <ArrowUpRight />
              </button>
            ) : (
              <small>
                {
                  [
                    t("Ingresos del período", "Period revenue"),
                    t("Incluye entregados", "Includes delivered"),
                    t("Por pedido pago", "Per paid order"),
                  ][i]
                }
              </small>
            )}
          </article>
        ))}
      </div>
      <div className="grid lg:grid-cols-[1.7fr_1fr] gap-4 mb-4">
        <article>
          <div className="between">
            <h2>{t("Cobros diarios", "Daily payments")}</h2>
            <small>
              {hover !== null
                ? date(days[hover]) + " · " + money(amounts[hover])
                : t("Millones de ARS", "ARS millions")}
            </small>
          </div>
          <svg
            viewBox="0 0 604 232"
            className="chart"
            role="img"
            aria-label={t(
              "Cobros diarios. Datos debajo.",
              "Daily payments. Values below.",
            )}
            onMouseLeave={() => setHover(null)}
          >
            <defs>
              <linearGradient id="gradient" x2="0" y2="1">
                <stop stopColor="#32b094" stopOpacity=".42" />
                <stop offset="1" stopColor="#32b094" stopOpacity=".01" />
              </linearGradient>
            </defs>
            {[0, 1, 2, 3, 4].map((i) => (
              <g key={i}>
                <path
                  d={"M70 " + (188 - i * 40.75) + "h500"}
                  stroke="#dce7e5"
                  strokeDasharray="4 4"
                />
                <text x={0} y={192 - i * 40.75}>
                  {((i * limit) / 4000000).toLocaleString(t("es", "en"), {
                    notation: "compact",
                  })}
                </text>
              </g>
            ))}
            <path
              d={"M70 188L" + points.join(" ") + "L570 188Z"}
              fill="url(#gradient)"
            />
            <polyline
              points={points.join(" ")}
              fill="none"
              stroke="#148673"
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
            {points.map(([x, y], i) => (
              <g key={i}>
                <circle
                  cx={x}
                  cy={y}
                  r={hover === i ? 7 : 4}
                  fill="white"
                  stroke="#12816e"
                  strokeWidth={2.5}
                />
                {(i % (d === 30 ? 6 : d === 14 ? 3 : 2) === 0 || i === d - 1) &&
                  !(d === 14 && i === 12) && (
                    <text x={x} y="220" textAnchor="middle">
                      {date(days[i])}
                    </text>
                  )}
                <rect
                  x={x - 250 / (d - 1)}
                  y="10"
                  width={500 / (d - 1)}
                  height="185"
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onClick={() => setHover(i)}
                />
              </g>
            ))}
          </svg>
          <details>
            <summary>{t("Ver importes por día", "View daily amounts")}</summary>
            {days.map((day, i) => (
              <div className="between" key={day}>
                {date(day)}
                <b>{money(amounts[i])}</b>
              </div>
            ))}
          </details>
        </article>
        <article>
          <h2>{t("Ventas por categoría", "Sales by category")}</h2>
          <div className="flex items-center justify-center gap-6 flex-wrap mt-7 lg:min-h-44">
            <div className="relative w-36">
              <svg viewBox="0 0 120 120" aria-hidden="true">
                {parts.map((x, i) => (
                  <circle
                    key={i}
                    cx="60"
                    cy="60"
                    r="50"
                    pathLength="100"
                    stroke={colors[i]}
                    strokeWidth="15"
                    fill="none"
                    strokeDasharray={Math.max(x - 0.6, 0) + " 100"}
                    strokeDashoffset={
                      -parts.slice(0, i).reduce((a, b) => a + b, 0)
                    }
                    transform="rotate(-90 60 60)"
                  />
                ))}
              </svg>
              <div className="absolute inset-0 grid place-content-center text-center">
                <b className="text-2xl">
                  {products.reduce((a, b) => a + b.qty, 0)}
                </b>
                <small>{t("unidades", "units")}</small>
              </div>
            </div>
            <div className="grow min-w-34">
              {parts.map((x, i) => (
                <div className="between my-2" key={i}>
                  <div>
                    <i style={{ background: colors[i] }} />
                    {tr(cats[i])}
                    <small>{money((x * total) / 100)}</small>
                  </div>
                  <b>{x.toFixed(1)}%</b>
                </div>
              ))}
            </div>
          </div>
        </article>
      </div>
    </>
  );
}
