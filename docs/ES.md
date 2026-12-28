# Faro · Operaciones de comercio electrónico

**Mario Fuentes** · [English](../README.md) · [**Probar Faro**](https://thekhadajhin.github.io/faro-ecommerce-platform/) · [Recorrido visual](https://thekhadajhin.github.io/faro-ecommerce-platform/tour.html) · [Arquitectura y pruebas](ENGINEERING.md)

Una persona compra dos auriculares. Antes de que pague, el equipo de catálogo cambia la lista de precios. ¿Cuánto se debería cobrar? Faro guarda el precio acordado al crear el pedido, reserva las unidades y registra el ingreso el día en que se confirma el pago.

![Resumen de ventas con datos ficticios en pesos argentinos](resumen.png)

## Probar sin instalar

[Abrí la demo](https://thekhadajhin.github.io/faro-ecommerce-platform/) y elegí **Probar tienda** o **Catálogo → Importar Excel / CSV → Usar ejemplo de 500**. Las planillas se procesan en tu navegador y los roles se simulan. Los cambios se guardan en la pestaña mientras haya almacenamiento disponible y se reinician al recargar en otro día.

## Cómo ejecutar la versión completa

Con Docker y Docker Compose v2, abrí una terminal en la carpeta del proyecto y ejecutá `docker compose up --build`. La primera vez se descargan las dependencias. Entrá a [la aplicación](http://127.0.0.1:8000) o a [Swagger](http://127.0.0.1:8000/docs). Para detenerla ejecutá `docker compose down`. El volumen local conserva la base.

Si descargaste el ZIP con la interfaz compilada, también podés usar Python 3.12 sin Node ni Docker. Desde la carpeta raíz, en un entorno virtual activo, ejecutá estos comandos.

```sh
python -m pip install -r requirements.txt
python -m uvicorn api.main:app
```

## Recorrido para una entrevista

1. Abrí **Catálogo → Importar Excel / CSV** y cargá [el CSV con un código repetido](../examples/duplicate.csv). Descargá los errores. La fila válida tampoco se aplica.
2. Elegí **Usar ejemplo de 500 → Validar y comparar**. Sobre el catálogo inicial vas a ver 491 altas y 9 actualizaciones. Aplicá el lote, revisá los movimientos en **Actividad** y volvé a **Catálogo → Deshacer lote** antes de modificar otros datos.
3. En **Tienda** agregá Arco Studio. En el carrito elegí envío, responsable inscripto y transferencia. Sumá una unidad y volvé a abrir el carrito. El pedido conserva las tres opciones y suma $125.000.
4. Simulá la aprobación y avanzá hasta la entrega. El total de siete días pasa de $7.073.700 a $7.198.700. El cobro se registra una sola vez. Si rechazás otro pedido pendiente, recuperás su stock.
5. Reiniciá la demo y aprobá el pedido **#1248**, creado ayer. En **Resumen → Ver importes por día**, solo cambia el importe de hoy. El gráfico usa fecha de cobro. El stock bajo y los pedidos recientes reflejan el estado actual.

![Comparación de precios y existencias del archivo de ejemplo](import.png)

[Planilla de 500 productos](../examples/faro-500.xlsx) · [Carrito](cart.png) · [Pedido](order.png) · [Catálogo móvil](mobile.png)

## Qué se puede comprobar

El administrador gestiona productos, importaciones y reinicios. El operador revisa ventas, exporta el catálogo y gestiona pedidos. El cliente ve la tienda y los pedidos nuevos de su sesión. En la versión completa, la API verifica los permisos. El selector de roles es libre por defecto para facilitar la evaluación.

Las sesiones del servidor duran 24 horas. Al recargar se mantienen las operaciones confirmadas. El carrito abierto vive en la pestaña. El reinicio recupera los nueve productos y 221 pedidos ficticios, y limpia el historial de la sesión.

Esta recreación independiente se desarrolló con asistencia de IA a partir de mi experiencia en catálogos, compras, permisos, notificaciones y reportes. Los precios y resultados son ilustrativos. Los cobros, envíos y avisos son simulados. Los gráficos se calculan en React y SVG. Usá únicamente datos ficticios.

La carpeta `docs` incluye la demo interactiva y el recorrido en imágenes. La aplicación completa necesita un servidor con Python y una base de datos. Consultá [las instrucciones técnicas](ENGINEERING.md) antes de alojarla.
