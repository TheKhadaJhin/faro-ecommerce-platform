# Faro · Retail operations

**Mario Fuentes** · [Español](docs/ES.md) · [**Try Faro**](https://thekhadajhin.github.io/faro-ecommerce-platform/) · [Visual tour](https://thekhadajhin.github.io/faro-ecommerce-platform/tour.html) · [Architecture & tests](docs/ENGINEERING.md) · [GitHub](https://github.com/TheKhadaJhin)

What happens when a spreadsheet changes a product price after a customer has placed an order? Faro keeps the original price on the order, validates all rows before applying a batch and shows which products changed. Try it with a [500-row workbook](examples/faro-500.xlsx) or a [duplicate SKU](examples/duplicate.csv).

![Faro sales overview with fictional revenue in ARS, daily collections and category breakdown](docs/overview.png)

## Try it in your browser

Open the **[interactive demo](https://thekhadajhin.github.io/faro-ecommerce-platform/)**. Choose EN to switch to English, then try the store or validate the 500-row sample in Catalog. No signup required. The demo processes spreadsheets and simulates roles in your tab. Use fictional data only. The full version below runs FastAPI and PostgreSQL with server-side validation and permissions.

## Run the app locally

From the project root, with Docker Compose v2, run the following command.

```sh
docker compose up --build
```

Once the server starts, visit [Faro on your computer](http://127.0.0.1:8000) and switch to **EN** in the top bar. [Swagger](http://127.0.0.1:8000/docs) describes the API. The first build downloads dependencies. Stop with `docker compose down`. The local PostgreSQL volume persists. See [alternative setup](docs/ENGINEERING.md) for Python and SQLite.

## Two minutes with the product

1. In **Catalog → Import Excel / CSV**, upload the duplicate CSV. Download the errors and verify that neither row was applied.
2. Choose **Use 500-row sample → Validate and compare**. On a fresh catalog, the preview contains 9 updates and 491 additions. Apply the batch, open **Activity** to inspect the changes, then return to **Catalog** and undo it.
3. In **Store**, add Arco Studio. Select shipping, business and transfer. Increase the quantity to two. Close and reopen the cart. The selections stay in place. Place the order for ARS 125,000.
4. Approve the test payment, prepare and deliver. The seven-day total increases from ARS 7,073,700 to ARS 7,198,700 once. Reject a different pending order to see the inventory return.
5. Reset from the top bar. Change roles to compare the operator and customer views. Each browser session has its own dataset. Reloading retains confirmed changes until the session expires.

![Validation and before/after comparison for 500 items](docs/import.png)

[Cart](docs/cart.png) · [Paid order](docs/order.png) · [Mobile catalog](docs/mobile.png)

## Background and scope

I worked on catalog updates, checkout, permissions, order notifications and reporting in e-commerce. Faro is a separate, AI-assisted reconstruction of those workflows using invented products, orders and prices. The dashboard uses React and SVG. It does not embed a client's BI reports. All amounts are illustrative.

The API enforces role permissions and stock rules. The default role switcher is intentionally open within each demo session. Payment approval, delivery and email notifications are simulated. Do not enter personal or business data. [Hosting limits and third-party notices](docs/ENGINEERING.md#hosting) are included.
