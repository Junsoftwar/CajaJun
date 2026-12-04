const STORAGE_KEY = "cajaju_v3";
const CLAVE_PERMANENTE = "CAJAJU-2026";
const CLAVE_MENSUAL = "CAJUN_2027";
const DIAS_LICENCIA_MENSUAL = 30;
const LLAVE_ACTIVADO = "cajaju_activada_v1";
const LLAVE_LICENCIA = "cajaju_licencia_v2";
const CLAVE_QR_STORAGE = "cajaju_qr_pago";

const estadoInicial = {
  tienda: "Tienda",
  productos: [],
  carrito: [],
  ventas: [],
  fiados: [],
  listaCompras: []
};

let eventosConfigurados = false;
let appIniciada = false;
let interceptadorBotonConfigurado = false;
let toquesTienda = 0;
let temporizadorToques = null;
let filtroPeriodo = "hoy"; // "hoy" | "mes" | "todo"

function clonarEstadoInicial() {
  return JSON.parse(JSON.stringify(estadoInicial));
}

function escaparHTML(texto) {
  return String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function cargarEstado() {
  const base = clonarEstadoInicial();
  try {
    const guardado = localStorage.getItem(STORAGE_KEY);
    if (!guardado) return base;

    const parsed = JSON.parse(guardado);
    return {
      tienda: typeof parsed.tienda === "string" && parsed.tienda.trim() ? parsed.tienda.trim() : base.tienda,
      productos: Array.isArray(parsed.productos) ? parsed.productos : base.productos,
      carrito: Array.isArray(parsed.carrito) ? parsed.carrito : base.carrito,
      ventas: Array.isArray(parsed.ventas) ? parsed.ventas : base.ventas,
      fiados: Array.isArray(parsed.fiados) ? parsed.fiados : base.fiados,
      listaCompras: Array.isArray(parsed.listaCompras) ? parsed.listaCompras : base.listaCompras
    };
  } catch (err) {
    console.warn("No se pudo leer el estado guardado:", err);
    return base;
  }
}

let estado = clonarEstadoInicial();

function guardarEstado() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(estado));
    return true;
  } catch (err) {
    console.warn("No se pudo guardar en localStorage:", err);
    return false;
  }
}

function bs(valor) {
  const num = Number(valor);
  return `Bs. ${(Number.isFinite(num) ? num : 0).toFixed(2)}`;
}

function configurarNavegacion() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("activa"));
      document.querySelectorAll(".vista").forEach((v) => v.classList.remove("activa"));

      btn.classList.add("activa");
      const destino = document.getElementById(`tab-${btn.dataset.tab}`);
      if (destino) destino.classList.add("activa");
      if (btn.dataset.tab === "qr") actualizarMontoQR();
    });
  });
}

function filtrarVentasPorPeriodo(ventas) {
  const ahora = new Date();
  const diaHoy = ahora.getDate();
  const mesHoy = ahora.getMonth();
  const anioHoy = ahora.getFullYear();

  const prefijoDiaMes = `${String(diaHoy).padStart(2, "0")}/${String(mesHoy + 1).padStart(2, "0")}`;
  const sufijoMes = `/${String(mesHoy + 1).padStart(2, "0")}`;

  return ventas.filter((v) => {
    if (filtroPeriodo === "todo") return true;

    if (Number.isFinite(v.timestamp)) {
      const d = new Date(v.timestamp);
      if (filtroPeriodo === "hoy") {
        return d.getDate() === diaHoy && d.getMonth() === mesHoy && d.getFullYear() === anioHoy;
      }
      if (filtroPeriodo === "mes") {
        return d.getMonth() === mesHoy && d.getFullYear() === anioHoy;
      }
    }

    const fechaTxt = String(v.fecha || "");
    if (filtroPeriodo === "hoy") return fechaTxt.startsWith(prefijoDiaMes);
    if (filtroPeriodo === "mes") return fechaTxt.includes(sufijoMes);
    return true;
  });
}

function calcularMetricas() {
  const ventasValidas = estado.ventas.filter((v) => v.estado !== "anulada");
  const ventasFiltradas = filtrarVentasPorPeriodo(ventasValidas);

  const ventasContado = ventasFiltradas.reduce((acc, v) => acc + (Number(v.total) || 0), 0);
  const gananciaReal = ventasFiltradas.reduce((acc, v) => acc + (Number(v.ganancia) || 0), 0);
  const fiadosPendientes = estado.fiados
    .filter((f) => !f.pagado)
    .reduce((acc, f) => acc + (Number(f.total) || 0), 0);

  return { ventasContado, gananciaReal, fiadosPendientes };
}

function setTexto(id, valor) {
  const el = document.getElementById(id);
  if (el) el.textContent = valor;
}

function actualizarMontoQR() {
  const totalEl = document.getElementById("total-carrito");
  const montoPestana = document.getElementById("montoQRPestana");
  const montoModal = document.getElementById("montoACobrarQR");

  if (montoPestana) {
    montoPestana.textContent = totalEl ? `Total actual: ${totalEl.textContent}` : "";
  }
  if (montoModal) {
    montoModal.textContent = totalEl ? `Total: ${totalEl.textContent}` : "";
  }
}

function renderTodo() {
  setTexto("nombre-tienda", estado.tienda);

  const { ventasContado, gananciaReal, fiadosPendientes } = calcularMetricas();

  setTexto("top-ventas", bs(ventasContado));
  setTexto("top-ganancia", bs(gananciaReal));
  setTexto("top-fiados", bs(fiadosPendientes));

  setTexto("rep-ventas", bs(ventasContado));
  setTexto("rep-ganancia", bs(gananciaReal));
  setTexto("rep-fiados", bs(fiadosPendientes));

  renderProductosCaja();
  renderCarrito();
  renderTablaProductos();
  renderFiados();
  renderVentas();
  renderListaCompras();
  guardarEstado();
}

function renderProductosCaja() {
  const cont = document.getElementById("lista-productos-caja");
  const buscador = document.getElementById("buscador");
  if (!cont) return;

  const filtro = (buscador ? buscador.value : "").toLowerCase().trim();
  cont.innerHTML = "";

  const filtrados = estado.productos.filter((p) =>
    String(p.nombre || "").toLowerCase().includes(filtro)
  );

  if (filtrados.length === 0) {
    cont.innerHTML = `<p class="prod-meta">No hay productos que coincidan.</p>`;
    return;
  }

  filtrados.forEach((p) => {
    const stock = Math.max(0, Number(p.stock) || 0);
    const card = document.createElement("div");
    card.className = "prod-card";
    card.innerHTML = `
      <div>
        <strong>${escaparHTML(p.nombre)}</strong>
        <div class="prod-precio">${bs(p.precio)}</div>
        <div class="prod-meta">Stock: ${stock}</div>
      </div>
      <button type="button" ${stock <= 0 ? "disabled" : ""} onclick="agregarCarrito(${Number(p.id)})">
        ${stock > 0 ? "Añadir" : "Agotado"}
      </button>
    `;
    cont.appendChild(card);
  });
}

function agregarCarrito(idProd) {
  const prod = estado.productos.find((p) => p.id === idProd);
  const stockDisponible = prod ? Math.max(0, Number(prod.stock) || 0) : 0;
  if (!prod || stockDisponible <= 0) return;

  const existe = estado.carrito.find((item) => item.id === idProd);
  if (existe) {
    if (existe.cantidad < stockDisponible) existe.cantidad += 1;
  } else {
    estado.carrito.push({
      id: prod.id,
      nombre: prod.nombre,
      costo: Number(prod.costo) || 0,
      precio: Number(prod.precio) || 0,
      cantidad: 1
    });
  }
  renderTodo();
}

function renderCarrito() {
  const ul = document.getElementById("lista-carrito");
  if (!ul) return;

  ul.innerHTML = "";
  let total = 0;

  if (estado.carrito.length === 0) {
    ul.innerHTML = `<li class="prod-meta">Carrito vacío. Toca un producto para añadir.</li>`;
    setTexto("total-carrito", bs(0));
    actualizarMontoQR();
    return;
  }

  estado.carrito.forEach((item) => {
    const cant = Math.max(0, Number(item.cantidad) || 0);
    const precio = Number(item.precio) || 0;
    const sub = precio * cant;
    total += sub;

    const li = document.createElement("li");
    li.className = "item-fila";
    li.innerHTML = `
      <span>${escaparHTML(item.nombre)} <strong>x${cant}</strong></span>
      <span>${bs(sub)}</span>
    `;
    ul.appendChild(li);
  });

  setTexto("total-carrito", bs(total));
  actualizarMontoQR();
}

function agregarProductoAListaCompras(prod, cantidadSugerida = 1) {
  if (!prod) return;
  const nombreNorm = String(prod.nombre || "").trim().toLowerCase();
  if (!nombreNorm) return;

  const yaExiste = estado.listaCompras.some(
    (item) =>
      item.productoId === prod.id ||
      String(item.nombre || "").trim().toLowerCase() === nombreNorm
  );

  if (!yaExiste) {
    estado.listaCompras.unshift({
      id: Date.now() + Math.floor(Math.random() * 10000),
      nombre: prod.nombre,
      cantidad: Math.max(1, Number(cantidadSugerida) || 1),
      productoId: prod.id
    });
  }
}

function procesarVenta(tipo) {
  if (estado.carrito.length === 0) {
    alert("Primero añade productos a la venta.");
    return;
  }

  const inputCliente = document.getElementById("cliente-fiado");
  const cliente = inputCliente ? inputCliente.value.trim() : "";

  if (tipo === "fiado" && !cliente) {
    alert("Escribe el nombre del cliente para registrar el fiado.");
    if (inputCliente) inputCliente.focus();
    return;
  }

  let total = 0;
  let ganancia = 0;
  const itemsVendidos = [];
  const agotadosEnVenta = [];

  estado.carrito.forEach((item) => {
    const prod = estado.productos.find((p) => p.id === item.id);
    const stockActual = prod ? Math.max(0, Number(prod.stock) || 0) : Number(item.cantidad) || 0;
    const cantVendida = Math.min(Math.max(0, Number(item.cantidad) || 0), stockActual);
    const precio = Number(item.precio) || 0;
    const costo = Number(item.costo) || 0;

    if (cantVendida <= 0) return;

    total += precio * cantVendida;
    ganancia += (precio - costo) * cantVendida;

    itemsVendidos.push({
      productoId: item.id,
      nombre: item.nombre,
      cantidad: cantVendida,
      precio,
      costo
    });

    if (prod) {
      prod.stock = Math.max(0, stockActual - cantVendida);
      if (prod.stock === 0) {
        agregarProductoAListaCompras(prod, 1);
        agotadosEnVenta.push(prod.nombre);
      }
    }
  });

  if (itemsVendidos.length === 0) {
    alert("No hay stock suficiente para completar la venta.");
    return;
  }

  const fecha = new Date().toLocaleString("es-BO", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });

  const resumenItems = itemsVendidos
    .map((item) => `${item.nombre} x${item.cantidad}`)
    .join(", ");

  const avisoAgotados =
    agotadosEnVenta.length > 0
      ? `\nStock agotado añadido a Lista de compras: ${agotadosEnVenta.join(", ")}.`
      : "";

  if (tipo === "contado") {
    estado.ventas.unshift({
      id: Date.now() + Math.floor(Math.random() * 1000),
      timestamp: Date.now(),
      fecha,
      tipo: "contado",
      cliente: cliente || "Cliente general",
      total,
      ganancia,
      items: itemsVendidos,
      estado: "activa"
    });
    alert(`Venta al contado registrada: ${resumenItems} — ${bs(total)}${avisoAgotados}`);
  } else {
    estado.fiados.unshift({
      id: Date.now() + Math.floor(Math.random() * 1000),
      fecha,
      cliente,
      total,
      ganancia,
      items: itemsVendidos,
      pagado: false
    });
    alert(`Fiado registrado a nombre de ${cliente} (${resumenItems}) por ${bs(total)}${avisoAgotados}`);
  }

  estado.carrito = [];
  if (inputCliente) inputCliente.value = "";
  renderTodo();
}

function anularVenta(idVenta) {
  const venta = estado.ventas.find((v) => v.id === idVenta);
  if (!venta || venta.estado === "anulada") return;

  const confirmar = confirm(
    `¿Anular la venta de "${venta.cliente}" por ${bs(venta.total)} y devolver los productos al stock?`
  );
  if (!confirmar) return;

  if (Array.isArray(venta.items)) {
    venta.items.forEach((item) => {
      const prod = estado.productos.find((p) => p.id === item.productoId);
      if (prod) {
        const cant = Math.max(0, Number(item.cantidad) || 0);
        prod.stock = Math.max(0, Number(prod.stock) || 0) + cant;
      }
    });
  }

  venta.estado = "anulada";
  renderTodo();
}

function cobrarFiado(idFiado) {
  const fiado = estado.fiados.find((f) => f.id === idFiado);
  if (!fiado || fiado.pagado) return;

  fiado.pagado = true;
  estado.ventas.unshift({
    id: Date.now() + Math.floor(Math.random() * 1000),
    timestamp: Date.now(),
    fecha: new Date().toLocaleString("es-BO", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    }),
    tipo: "cobro_fiado",
    cliente: fiado.cliente,
    total: Number(fiado.total) || 0,
    ganancia: Number(fiado.ganancia) || 0,
    items: Array.isArray(fiado.items) ? fiado.items : [],
    estado: "activa"
  });

  renderTodo();
}

function eliminarDeudor(idFiado) {
  const fiado = estado.fiados.find((f) => f.id === idFiado);
  if (!fiado) return;

  const monto = Number(fiado.total) || 0;
  if (!fiado.pagado && monto > 0) {
    const forzar = confirm(
      `${fiado.cliente} aún figura como PENDIENTE por ${bs(monto)}. ¿Seguro que deseas eliminar este registro?`
    );
    if (!forzar) return;
  } else {
    const ok = confirm(`¿Eliminar a ${fiado.cliente} de la lista de fiados?`);
    if (!ok) return;
  }

  estado.fiados = estado.fiados.filter((f) => f.id !== idFiado);
  renderTodo();
}

function editarProducto(idProd) {
  const prod = estado.productos.find((p) => p.id === idProd);
  if (!prod) return;

  const costoActual = Number(prod.costo) || 0;
  const precioActual = Number(prod.precio) || 0;
  const stockActual = Math.max(0, Number(prod.stock) || 0);

  const nuevoCostoStr = prompt(
    `Editar COSTO de "${prod.nombre}" (actual: ${costoActual}):`,
    String(costoActual)
  );
  if (nuevoCostoStr === null) return;

  const nuevoPrecioStr = prompt(
    `Editar PRECIO de venta de "${prod.nombre}" (actual: ${precioActual}):`,
    String(precioActual)
  );
  if (nuevoPrecioStr === null) return;

  const nuevoStockStr = prompt(
    `Editar STOCK de "${prod.nombre}" (actual: ${stockActual}):`,
    String(stockActual)
  );
  if (nuevoStockStr === null) return;

  const nuevoCosto = nuevoCostoStr.trim() === "" ? costoActual : parseFloat(nuevoCostoStr);
  const nuevoPrecio = nuevoPrecioStr.trim() === "" ? precioActual : parseFloat(nuevoPrecioStr);
  const nuevoStock = nuevoStockStr.trim() === "" ? stockActual : parseInt(nuevoStockStr, 10);

  if (
    !Number.isFinite(nuevoCosto) ||
    nuevoCosto < 0 ||
    !Number.isFinite(nuevoPrecio) ||
    nuevoPrecio < 0 ||
    !Number.isInteger(nuevoStock) ||
    nuevoStock < 0
  ) {
    alert("Revisa los valores: Costo y Precio deben ser números válidos y Stock un entero igual o mayor a 0.");
    return;
  }

  prod.costo = nuevoCosto;
  prod.precio = nuevoPrecio;
  prod.stock = nuevoStock;

  if (nuevoStock === 0) {
    agregarProductoAListaCompras(prod, 1);
  }

  estado.carrito.forEach((item) => {
    if (item.id === idProd) {
      item.costo = nuevoCosto;
      item.precio = nuevoPrecio;
      if (item.cantidad > nuevoStock) {
        item.cantidad = nuevoStock;
      }
    }
  });
  estado.carrito = estado.carrito.filter((item) => item.cantidad > 0);

  renderTodo();
}

function eliminarProducto(idProd) {
  const prod = estado.productos.find((p) => p.id === idProd);
  if (!prod) return;

  const confirmar = confirm(`¿Seguro que deseas eliminar "${prod.nombre}" del inventario?`);
  if (!confirmar) return;

  estado.productos = estado.productos.filter((p) => p.id !== idProd);
  estado.carrito = estado.carrito.filter((item) => item.id !== idProd);
  renderTodo();
}

function renderTablaProductos() {
  const tbody = document.getElementById("tabla-productos");
  if (!tbody) return;

  tbody.innerHTML = "";

  if (estado.productos.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="prod-meta">No hay productos registrados.</td></tr>`;
    return;
  }

  estado.productos.forEach((p) => {
    const costo = Number(p.costo) || 0;
    const precio = Number(p.precio) || 0;
    const stock = Math.max(0, Number(p.stock) || 0);
    const ganUnit = precio - costo;

    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong>${escaparHTML(p.nombre)}</strong></td>
      <td>${bs(costo)}</td>
      <td>${bs(precio)}</td>
      <td>${bs(ganUnit)}</td>
      <td>${stock}</td>
      <td>
        <button type="button" class="btn-pequeno" onclick="editarProducto(${Number(p.id)})">
          Editar
        </button>
        <button type="button" class="btn-pequeno btn-eliminar" onclick="eliminarProducto(${Number(p.id)})">
          Eliminar
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function renderFiados() {
  const ul = document.getElementById("lista-fiados");
  if (!ul) return;

  ul.innerHTML = "";

  if (estado.fiados.length === 0) {
    ul.innerHTML = `<li class="prod-meta">No hay fiados registrados.</li>`;
    return;
  }

  estado.fiados.forEach((f) => {
    const detalleProductos =
      Array.isArray(f.items) && f.items.length > 0
        ? f.items
            .map((item) => `${escaparHTML(item.nombre)} x${Math.max(0, Number(item.cantidad) || 0)}`)
            .join(", ")
        : "";

    const li = document.createElement("li");
    li.className = "item-fila";
    li.innerHTML = `
      <div>
        <strong>${escaparHTML(f.cliente)}</strong> <span class="prod-meta">(${escaparHTML(f.fecha)})</span><br />
        ${detalleProductos ? `<small style="color:#374151;">Llevó: ${detalleProductos}</small><br />` : ""}
        <span>${bs(f.total)}</span> — <small>${f.pagado ? "Pagado" : "Pendiente"}</small>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        ${
          !f.pagado
            ? `<button type="button" class="btn-pequeno" onclick="cobrarFiado(${Number(f.id)})">Marcar Pagado</button>`
            : ""
        }
        <button type="button" class="btn-pequeno btn-eliminar" onclick="eliminarDeudor(${Number(f.id)})">
          Eliminar
        </button>
      </div>
    `;
    ul.appendChild(li);
  });
}

function obtenerEtiquetaGrupoVenta(v) {
  const ahora = new Date();
  const inicioHoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).getTime();
  const inicioAyer = inicioHoy - 24 * 60 * 60 * 1000;

  if (Number.isFinite(v.timestamp)) {
    const d = new Date(v.timestamp);
    const inicioVenta = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

    if (inicioVenta === inicioHoy) return "Hoy";
    if (inicioVenta === inicioAyer) return "Ayer";

    const mesAnio = d.toLocaleDateString("es-BO", { month: "long", year: "numeric" });
    const capitalizado = mesAnio.charAt(0).toUpperCase() + mesAnio.slice(1);
    const diaTexto = d.toLocaleDateString("es-BO", { day: "2-digit", month: "2-digit" });

    if (d.getMonth() === ahora.getMonth() && d.getFullYear() === ahora.getFullYear()) {
      return `Este mes · ${diaTexto}`;
    }
    return capitalizado;
  }

  const fechaTxt = String(v.fecha || "");
  const prefijoHoy = `${String(ahora.getDate()).padStart(2, "0")}/${String(ahora.getMonth() + 1).padStart(2, "0")}`;
  if (fechaTxt.startsWith(prefijoHoy)) return "Hoy";
  const soloDiaMes = fechaTxt.split(",")[0].trim();
  return soloDiaMes ? `Fecha ${soloDiaMes}` : "Anteriores";
}

function renderVentas() {
  const ul = document.getElementById("lista-ventas");
  if (!ul) return;

  ul.innerHTML = "";

  if (estado.ventas.length === 0) {
    ul.innerHTML = `<li class="prod-meta">Aún no hay ventas registradas.</li>`;
    return;
  }

  let grupoActual = null;

  estado.ventas.forEach((v) => {
    const grupo = obtenerEtiquetaGrupoVenta(v);

    if (grupo !== grupoActual) {
      grupoActual = grupo;
      const headerLi = document.createElement("li");
      headerLi.style.cssText =
        "background:#f1f5f9;color:#0f4c81;font-weight:800;font-size:0.82rem;padding:6px 10px;border-radius:6px;margin-top:4px;text-transform:uppercase;letter-spacing:0.3px;";
      headerLi.textContent = grupo;
      ul.appendChild(headerLi);
    }

    const anulada = v.estado === "anulada";
    const detalleProductos =
      Array.isArray(v.items) && v.items.length > 0
        ? v.items
            .map((item) => `${escaparHTML(item.nombre)} x${Math.max(0, Number(item.cantidad) || 0)}`)
            .join(", ")
        : escaparHTML(v.cliente || "Venta");

    const tieneClienteEspecifico = v.cliente && v.cliente !== "Cliente general";

    const li = document.createElement("li");
    li.className = "item-fila";
    li.style.opacity = anulada ? "0.6" : "1";
    li.innerHTML = `
      <div>
        <strong>${detalleProductos}</strong> <span class="prod-meta">(${escaparHTML(v.fecha)})</span><br />
        ${tieneClienteEspecifico ? `<small>Cliente: ${escaparHTML(v.cliente)} · </small>` : ""}<small>Ganancia: ${bs(v.ganancia)}${anulada ? " · <strong>ANULADA</strong>" : ""}</small>
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <strong style="${anulada ? "text-decoration:line-through;" : ""}">${bs(v.total)}</strong>
        ${
          !anulada
            ? `<button type="button" class="btn-pequeno btn-eliminar" onclick="anularVenta(${Number(v.id)})">Anular</button>`
            : ""
        }
      </div>
    `;
    ul.appendChild(li);
  });
}

/* =========================================================
   FILTRO POR PERIODO (HOY / ESTE MES / TODO)
   ========================================================= */

function asegurarFiltroPeriodoReportes() {
  const vistaReportes = document.getElementById("tab-reportes");
  if (!vistaReportes || document.getElementById("cajaju-filtro-periodo")) return;

  const barra = document.createElement("div");
  barra.id = "cajaju-filtro-periodo";
  barra.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;align-items:center;";
  barra.innerHTML = `
    <span class="prod-meta" style="font-weight:700;">Ver resumen:</span>
    <button type="button" class="btn-pequeno" data-periodo="hoy">Hoy</button>
    <button type="button" class="btn-pequeno btn-secundario" data-periodo="mes">Este mes</button>
    <button type="button" class="btn-pequeno btn-secundario" data-periodo="todo">Todo</button>
  `;

  vistaReportes.insertBefore(barra, vistaReportes.firstChild);

  barra.querySelectorAll("button[data-periodo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      filtroPeriodo = btn.dataset.periodo;
      barra.querySelectorAll("button[data-periodo]").forEach((b) => {
        b.classList.toggle("btn-secundario", b.dataset.periodo !== filtroPeriodo);
      });
      renderTodo();
    });
  });
}

/* =========================================================
   RESPALDO Y RESTAURACIÓN DE DATOS (PERDURABILIDAD)
   ========================================================= */

function exportarRespaldoJSON() {
  const paquete = {
    app: "CajaJun",
    version: "1.0",
    fechaExportacion: new Date().toISOString(),
    datos: {
      tienda: estado.tienda,
      productos: estado.productos,
      carrito: estado.carrito,
      ventas: estado.ventas,
      fiados: estado.fiados,
      listaCompras: estado.listaCompras
    }
  };

  const blob = new Blob([JSON.stringify(paquete, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  const fechaCorta = new Date().toISOString().slice(0, 10);
  const nombreLimpio = String(estado.tienda || "tienda")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  enlace.href = url;
  enlace.download = `respaldo-cajajun-${nombreLimpio || "tienda"}-${fechaCorta}.json`;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function importarRespaldoJSON(archivo) {
  if (!archivo) return;

  const lector = new FileReader();
  lector.onload = (e) => {
    try {
      const parsed = JSON.parse(String(e.target.result || ""));
      const fuente = parsed && parsed.datos && typeof parsed.datos === "object" ? parsed.datos : parsed;

      if (!fuente || !Array.isArray(fuente.productos)) {
        alert("El archivo seleccionado no tiene un formato de respaldo válido de CajaJun.");
        return;
      }

      const confirmar = confirm(
        "Esto reemplazará los datos actuales en este dispositivo con los del respaldo. ¿Deseas continuar?"
      );
      if (!confirmar) return;

      const base = clonarEstadoInicial();
      estado = {
        tienda: typeof fuente.tienda === "string" && fuente.tienda.trim() ? fuente.tienda.trim() : base.tienda,
        productos: Array.isArray(fuente.productos) ? fuente.productos : base.productos,
        carrito: Array.isArray(fuente.carrito) ? fuente.carrito : base.carrito,
        ventas: Array.isArray(fuente.ventas) ? fuente.ventas : base.ventas,
        fiados: Array.isArray(fuente.fiados) ? fuente.fiados : base.fiados,
        listaCompras: Array.isArray(fuente.listaCompras) ? fuente.listaCompras : base.listaCompras
      };

      renderTodo();
      alert("Respaldo restaurado correctamente.");
    } catch (err) {
      alert("No se pudo leer el archivo de respaldo. Verifica que sea un JSON válido.");
    }
  };
  lector.readAsText(archivo);
}

function asegurarSeccionRespaldo() {
  if (!document.body || document.getElementById("cajaju-seccion-respaldo")) return;

  const vistaReportes = document.getElementById("tab-reportes");
  const contenedorDestino = vistaReportes || document.querySelector("main") || document.body;

  const seccion = document.createElement("section");
  seccion.id = "cajaju-seccion-respaldo";
  seccion.className = "panel";

  seccion.innerHTML = `
    <div class="panel-header">
      <div>
        <h2>Respaldo de seguridad</h2>
        <p class="prod-meta">Guarda una copia de tus productos, ventas y fiados o restáurala en otro dispositivo.</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <button type="button" id="btn-exportar-respaldo" class="btn-pequeno">Descargar respaldo</button>
        <label for="input-importar-respaldo" class="btn-pequeno btn-secundario" style="cursor:pointer;display:inline-block;">
          Restaurar respaldo
        </label>
        <input type="file" id="input-importar-respaldo" accept=".json,application/json" style="display:none;" />
      </div>
    </div>
  `;

  contenedorDestino.appendChild(seccion);

  const btnExportar = document.getElementById("btn-exportar-respaldo");
  const inputImportar = document.getElementById("input-importar-respaldo");

  if (btnExportar) {
    btnExportar.addEventListener("click", exportarRespaldoJSON);
  }

  if (inputImportar) {
    inputImportar.addEventListener("change", (event) => {
      const archivo = event.target.files && event.target.files[0];
      importarRespaldoJSON(archivo);
      event.target.value = "";
    });
  }
}

/* =========================================================
   LISTA DE COMPRAS / REPOSICIÓN DE MERCADERÍA (SOLO EN PRODUCTOS)
   ========================================================= */

function asegurarSeccionListaCompras() {
  if (!document.body || document.getElementById("cajaju-seccion-compras")) return;

  const vistaProductos = document.getElementById("tab-productos");
  const contenedorDestino = vistaProductos || document.querySelector("main") || document.body;

  const seccion = document.createElement("section");
  seccion.id = "cajaju-seccion-compras";
  seccion.className = "panel";

  seccion.innerHTML = `
    <div class="panel-header">
      <div>
        <h2>Lista de compras / faltantes</h2>
        <p class="prod-meta">Los productos que se agotan (stock 0) se anotan aquí automáticamente.</p>
      </div>
      <button type="button" id="btn-cargar-agotados" class="btn-pequeno btn-secundario">
        Sincronizar agotados (stock 0)
      </button>
    </div>

    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
      <input
        id="input-compra-nombre"
        type="text"
        placeholder="¿Qué falta? (ej. Azúcar 1kg, Pilas AA)"
        style="flex:2;min-width:180px;width:auto;"
      />
      <input
        id="input-compra-cant"
        type="number"
        min="1"
        value="1"
        placeholder="Cant."
        style="width:84px;"
      />
      <button type="button" id="btn-agregar-compra" class="btn-pequeno">
        Anotar
      </button>
    </div>

    <ul id="lista-compras-faltantes" class="lista-simple"></ul>
  `;

  contenedorDestino.appendChild(seccion);

  const btnAgregar = document.getElementById("btn-agregar-compra");
  const inputNombre = document.getElementById("input-compra-nombre");
  const inputCant = document.getElementById("input-compra-cant");
  const btnAgotados = document.getElementById("btn-cargar-agotados");

  function agregarItemCompra() {
    const nombre = inputNombre ? inputNombre.value.trim() : "";
    const cantidad = Math.max(1, parseInt(inputCant ? inputCant.value : "1", 10) || 1);

    if (!nombre) {
      alert("Escribe el nombre de lo que falta comprar.");
      if (inputNombre) inputNombre.focus();
      return;
    }

    const prodCoincidente = estado.productos.find(
      (p) => String(p.nombre || "").trim().toLowerCase() === nombre.toLowerCase()
    );

    const existente = estado.listaCompras.find(
      (item) => String(item.nombre || "").trim().toLowerCase() === nombre.toLowerCase()
    );

    if (existente) {
      existente.cantidad = (Number(existente.cantidad) || 1) + cantidad;
    } else {
      estado.listaCompras.unshift({
        id: Date.now() + Math.floor(Math.random() * 1000),
        nombre: prodCoincidente ? prodCoincidente.nombre : nombre,
        cantidad,
        productoId: prodCoincidente ? prodCoincidente.id : null
      });
    }

    if (inputNombre) inputNombre.value = "";
    if (inputCant) inputCant.value = "1";
    renderTodo();
  }

  if (btnAgregar) btnAgregar.addEventListener("click", agregarItemCompra);
  if (inputNombre) {
    inputNombre.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        agregarItemCompra();
      }
    });
  }

  if (btnAgotados) {
    btnAgotados.addEventListener("click", () => {
      const agotados = estado.productos.filter((p) => (Number(p.stock) || 0) <= 0);
      if (agotados.length === 0) {
        alert("No hay productos con stock 0 en este momento.");
        return;
      }

      const antes = estado.listaCompras.length;
      agotados.forEach((prod) => agregarProductoAListaCompras(prod, 1));
      const agregados = estado.listaCompras.length - antes;

      if (agregados === 0) {
        alert("Todos los productos agotados ya están en tu lista de compras.");
      } else {
        renderTodo();
      }
    });
  }
}

function editarItemCompra(idCompra) {
  const item = estado.listaCompras.find((entry) => entry.id === idCompra);
  if (!item) return;

  const nombreActual = String(item.nombre || "");
  const cantActual = Math.max(1, Number(item.cantidad) || 1);

  const nuevoNombreStr = prompt("Editar nombre del faltante:", nombreActual);
  if (nuevoNombreStr === null) return;

  const nuevoNombre = nuevoNombreStr.trim();
  if (!nuevoNombre) {
    alert("El nombre no puede estar vacío.");
    return;
  }

  const nuevaCantStr = prompt(
    `Editar cantidad para "${nuevoNombre}" (actual: ${cantActual}):`,
    String(cantActual)
  );
  if (nuevaCantStr === null) return;

  const nuevaCant = parseInt(nuevaCantStr, 10);
  if (!Number.isInteger(nuevaCant) || nuevaCant < 1) {
    alert("Escribe una cantidad válida (1 o mayor).");
    return;
  }

  const prodCoincidente = estado.productos.find(
    (p) => String(p.nombre || "").trim().toLowerCase() === nuevoNombre.toLowerCase()
  );

  item.nombre = prodCoincidente ? prodCoincidente.nombre : nuevoNombre;
  item.cantidad = nuevaCant;
  item.productoId = prodCoincidente ? prodCoincidente.id : null;

  renderTodo();
}

function marcarComprado(idCompra) {
  const idx = estado.listaCompras.findIndex((item) => item.id === idCompra);
  if (idx === -1) return;

  const item = estado.listaCompras[idx];
  const cantComprada = Math.max(1, Number(item.cantidad) || 1);

  if (item.productoId !== null && item.productoId !== undefined) {
    const prod = estado.productos.find((p) => p.id === item.productoId);
    if (prod) {
      const sumar = confirm(
        `¿Sumar +${cantComprada} al stock de "${prod.nombre}" al quitarlo de la lista de compras?`
      );
      if (sumar) {
        prod.stock = Math.max(0, Number(prod.stock) || 0) + cantComprada;
      }
    }
  }

  estado.listaCompras.splice(idx, 1);
  renderTodo();
}

function renderListaCompras() {
  const ul = document.getElementById("lista-compras-faltantes");
  if (!ul) return;

  ul.innerHTML = "";

  if (!Array.isArray(estado.listaCompras) || estado.listaCompras.length === 0) {
    ul.innerHTML = `<li class="prod-meta">No hay faltantes anotados.</li>`;
    return;
  }

  estado.listaCompras.forEach((item) => {
    const li = document.createElement("li");
    li.className = "item-fila";
    li.innerHTML = `
      <div>
        <strong>${escaparHTML(item.nombre)}</strong>
        <span class="prod-meta"> — Cantidad: ${Math.max(1, Number(item.cantidad) || 1)}</span>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button type="button" class="btn-pequeno btn-secundario" onclick="editarItemCompra(${Number(item.id)})">
          Editar
        </button>
        <button type="button" class="btn-pequeno btn-exito" onclick="marcarComprado(${Number(item.id)})">
          Comprado
        </button>
      </div>
    `;
    ul.appendChild(li);
  });
}

/* =========================================================
   NOMBRE DE TIENDA EDITABLE (5 TOQUES RÁPIDOS)
   ========================================================= */

function abrirModalNombreTienda() {
  if (!document.body) return;
  const existente = document.getElementById("cajaju-modal-nombre-tienda");
  if (existente) existente.remove();

  const overlay = document.createElement("div");
  overlay.id = "cajaju-modal-nombre-tienda";
  overlay.style.cssText =
    "position:fixed;inset:0;background:rgba(15,23,42,0.65);display:flex;align-items:center;justify-content:center;padding:16px;z-index:9998;font-family:system-ui,-apple-system,sans-serif;";

  overlay.innerHTML = `
    <div style="background:#ffffff;color:#111827;max-width:380px;width:100%;padding:20px;border-radius:12px;box-shadow:0 12px 28px rgba(0,0,0,0.22);">
      <h3 style="margin:0 0 6px;font-size:1.1rem;">Nombre de la tienda</h3>
      <p style="margin:0 0 12px;font-size:0.88rem;color:#4b5563;">
        Personaliza el nombre que se muestra en tu tienda (se guarda en este dispositivo).
      </p>
      <input
        id="cajaju-input-nombre-tienda"
        type="text"
        maxlength="50"
        value="${escaparHTML(estado.tienda)}"
        style="width:100%;box-sizing:border-box;padding:9px 11px;border:1px solid #cbd5e1;border-radius:8px;font-size:0.95rem;margin-bottom:12px;"
      />
      <div style="display:flex;gap:8px;justify-content:flex-end;">
        <button type="button" id="cajaju-cancelar-tienda" class="btn-pequeno btn-secundario">Cancelar</button>
        <button type="button" id="cajaju-guardar-tienda" class="btn-pequeno">Guardar</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const input = document.getElementById("cajaju-input-nombre-tienda");
  const btnGuardar = document.getElementById("cajaju-guardar-tienda");
  const btnCancelar = document.getElementById("cajaju-cancelar-tienda");

  function cerrar() {
    overlay.remove();
  }

  function guardar() {
    const nuevoNombre = input ? input.value.trim() : "";
    if (!nuevoNombre) {
      alert("Escribe un nombre válido para la tienda.");
      if (input) input.focus();
      return;
    }
    estado.tienda = nuevoNombre;
    cerrar();
    renderTodo();
  }

  if (btnCancelar) btnCancelar.addEventListener("click", cerrar);
  if (btnGuardar) btnGuardar.addEventListener("click", guardar);
  if (input) {
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        guardar();
      } else if (e.key === "Escape") {
        cerrar();
      }
    });
    input.focus();
    input.select();
  }
}

function configurarCincoToquesTienda() {
  const elTienda = document.getElementById("nombre-tienda");
  if (!elTienda || elTienda.dataset.cincoToquesListo === "true") return;

  elTienda.dataset.cincoToquesListo = "true";
  elTienda.style.cursor = "pointer";
  elTienda.style.userSelect = "none";

  elTienda.addEventListener("click", () => {
    toquesTienda++;
    clearTimeout(temporizadorToques);

    if (toquesTienda >= 5) {
      toquesTienda = 0;
      abrirModalNombreTienda();
    } else {
      temporizadorToques = setTimeout(() => {
        toquesTienda = 0;
      }, 1500);
    }
  });
}

function cargarQRGuardado() {
  const imgQRConfig = document.getElementById("imgQRConfig");
  const textoSinQR = document.getElementById("textoSinQR");
  const imgQRCobro = document.getElementById("imgQRCobro");
  const avisoSinQRCobro = document.getElementById("avisoSinQRCobro");

  try {
    const qrDataUrl = localStorage.getItem(CLAVE_QR_STORAGE);
    if (qrDataUrl) {
      if (imgQRConfig) {
        imgQRConfig.src = qrDataUrl;
        imgQRConfig.style.display = "inline-block";
      }
      if (textoSinQR) textoSinQR.style.display = "none";

      if (imgQRCobro) {
        imgQRCobro.src = qrDataUrl;
        imgQRCobro.style.display = "block";
      }
      if (avisoSinQRCobro) avisoSinQRCobro.style.display = "none";
    } else {
      if (imgQRConfig) {
        imgQRConfig.removeAttribute("src");
        imgQRConfig.style.display = "none";
      }
      if (textoSinQR) textoSinQR.style.display = "block";

      if (imgQRCobro) {
        imgQRCobro.removeAttribute("src");
        imgQRCobro.style.display = "none";
      }
      if (avisoSinQRCobro) avisoSinQRCobro.style.display = "block";
    }
  } catch (error) {
    console.error("Error al leer el QR guardado:", error);
  }
}

function configurarQR() {
  const inputSubirQR = document.getElementById("inputSubirQR");
  const btnEliminarQR = document.getElementById("btnEliminarQR");
  const btnMostrarQRCobro = document.getElementById("btnMostrarQRCobro");
  const modalQR = document.getElementById("modalQR");
  const btnCerrarModalQR = document.getElementById("btnCerrarModalQR");

  if (inputSubirQR) {
    inputSubirQR.addEventListener("change", (event) => {
      const archivo = event.target.files[0];
      if (!archivo) return;

      if (!archivo.type.startsWith("image/")) {
        alert("Por favor selecciona un archivo de imagen válido (PNG, JPG o WEBP).");
        return;
      }

      const lector = new FileReader();
      lector.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const maxLado = 600;
          let ancho = img.width;
          let alto = img.height;

          if (ancho > maxLado || alto > maxLado) {
            if (ancho > alto) {
              alto = Math.round((alto * maxLado) / ancho);
              ancho = maxLado;
            } else {
              ancho = Math.round((ancho * maxLado) / alto);
              alto = maxLado;
            }
          }

          const canvas = document.createElement("canvas");
          canvas.width = ancho;
          canvas.height = alto;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, ancho, alto);
          ctx.drawImage(img, 0, 0, ancho, alto);

          const imagenOptimizada = canvas.toDataURL("image/png");

          try {
            localStorage.setItem(CLAVE_QR_STORAGE, imagenOptimizada);
            cargarQRGuardado();
            alert("Código QR guardado correctamente.");
          } catch (err) {
            alert("No se pudo guardar el QR. Verifica el espacio disponible.");
          }
        };
        img.src = e.target.result;
      };
      lector.readAsDataURL(archivo);
    });
  }

  if (btnEliminarQR) {
    btnEliminarQR.addEventListener("click", () => {
      const qrActual = localStorage.getItem(CLAVE_QR_STORAGE);
      if (!qrActual) {
        alert("No hay ningún QR guardado para eliminar.");
        return;
      }

      if (!confirm("¿Seguro que deseas eliminar el código QR guardado?")) return;

      localStorage.removeItem(CLAVE_QR_STORAGE);
      if (inputSubirQR) inputSubirQR.value = "";
      cargarQRGuardado();
      alert("Código QR eliminado.");
    });
  }

  if (btnMostrarQRCobro && modalQR) {
    btnMostrarQRCobro.addEventListener("click", () => {
      actualizarMontoQR();
      modalQR.style.display = "flex";
    });
  }

  if (btnCerrarModalQR && modalQR) {
    btnCerrarModalQR.addEventListener("click", () => {
      modalQR.style.display = "none";
    });
  }

  cargarQRGuardado();
}

function asegurarPieDeMarca() {
  if (!document.body || document.getElementById("cajaju-footer-marca")) return;
  const footer = document.createElement("footer");
  footer.id = "cajaju-footer-marca";
  footer.style.cssText =
    "text-align:center;padding:14px 12px;margin-top:24px;font-size:12px;color:#6b7280;border-top:1px solid #e5e7eb;";
  footer.innerHTML =
    '<strong><span style="color:#158052;">Caja</span><span style="color:#e6a800;">Jun</span></strong> — Sistema para Tiendas · Desarrollado por <strong>Junsoftwar</strong>';
  document.body.appendChild(footer);
}

function registrarServiceWorker() {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("./sw.js")
        .then((registro) => {
          console.log("CajaJun lista sin internet. Scope:", registro.scope);
        })
        .catch((error) => {
          console.warn("Error al registrar el Service Worker:", error);
        });
    });
  }
}

function configurarEventos() {
  if (eventosConfigurados) return;
  eventosConfigurados = true;

  configurarNavegacion();
  configurarQR();
  configurarCincoToquesTienda();

  const formProd = document.getElementById("form-producto");
  if (formProd) {
    formProd.addEventListener("submit", (e) => {
      e.preventDefault();
      const nombre = document.getElementById("prod-nombre").value.trim();
      const costo = parseFloat(document.getElementById("prod-costo").value);
      const precio = parseFloat(document.getElementById("prod-precio").value);
      const stock = parseInt(document.getElementById("prod-stock").value, 10);

      if (!nombre || !Number.isFinite(costo) || costo < 0 || !Number.isFinite(precio) || precio < 0 || !Number.isInteger(stock) || stock < 0) {
        alert("Revisa que los datos del producto sean válidos.");
        return;
      }

      const nuevoProd = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        nombre,
        costo,
        precio,
        stock
      };
      estado.productos.push(nuevoProd);
      if (stock === 0) {
        agregarProductoAListaCompras(nuevoProd, 1);
      }
      e.target.reset();
      renderTodo();
    });
  }

  const btnCobrar = document.getElementById("btn-cobrar-contado");
  if (btnCobrar) btnCobrar.addEventListener("click", () => procesarVenta("contado"));

  const btnFiar = document.getElementById("btn-fiar");
  if (btnFiar) btnFiar.addEventListener("click", () => procesarVenta("fiado"));

  const btnLimpiar = document.getElementById("btn-limpiar");
  if (btnLimpiar) {
    btnLimpiar.addEventListener("click", () => {
      estado.carrito = [];
      renderTodo();
    });
  }

  const buscador = document.getElementById("buscador");
  if (buscador) buscador.addEventListener("input", renderProductosCaja);
}

function iniciarCajaJun() {
  if (appIniciada) return;
  appIniciada = true;

  asegurarPieDeMarca();
  asegurarSeccionListaCompras();
  asegurarSeccionRespaldo();
  asegurarFiltroPeriodoReportes();
  estado = cargarEstado();
  configurarEventos();
  renderTodo();
  registrarServiceWorker();
}

function obtenerEstadoLicencia() {
  try {
    const raw = localStorage.getItem(LLAVE_LICENCIA);
    if (raw) {
      const lic = JSON.parse(raw);
      if (lic && lic.tipo === "permanente") {
        return { activa: true, tipo: "permanente", vencida: false };
      }
      if (lic && lic.tipo === "mensual" && Number.isFinite(lic.expira)) {
        if (Date.now() < lic.expira) {
          return { activa: true, tipo: "mensual", vencida: false, expira: lic.expira };
        }
        return { activa: false, tipo: "mensual", vencida: true };
      }
    }

    if (localStorage.getItem(LLAVE_ACTIVADO) === "true") {
      localStorage.setItem(LLAVE_LICENCIA, JSON.stringify({ tipo: "permanente" }));
      return { activa: true, tipo: "permanente", vencida: false };
    }
  } catch (err) {
    console.warn("Error al verificar licencia:", err);
  }

  return { activa: false, tipo: null, vencida: false };
}

function activarLicencia(tipo) {
  if (tipo === "permanente") {
    localStorage.setItem(LLAVE_LICENCIA, JSON.stringify({ tipo: "permanente" }));
    localStorage.setItem(LLAVE_ACTIVADO, "true");
    return;
  }

  if (tipo === "mensual") {
    const ms30Dias = DIAS_LICENCIA_MENSUAL * 24 * 60 * 60 * 1000;
    const expira = Date.now() + ms30Dias;
    localStorage.setItem(LLAVE_LICENCIA, JSON.stringify({ tipo: "mensual", expira }));
    localStorage.removeItem(LLAVE_ACTIVADO);
  }
}

function renderModalActivacionVisual(vencida = false) {
  if (!document.body || document.getElementById("cajaju-overlay-activacion")) return;

  const overlay = document.createElement("div");
  overlay.id = "cajaju-overlay-activacion";
  overlay.style.cssText =
    "position:fixed;inset:0;background:rgba(15,23,42,0.75);display:flex;align-items:center;justify-content:center;padding:16px;z-index:9999;font-family:system-ui,-apple-system,sans-serif;";

  const mensaje = vencida
    ? "Tu acceso mensual de 30 días ha finalizado. Ingresa el código de renovación o de licencia permanente para continuar."
    : "Escribe el identificador de tu tienda para abrir la caja y el inventario.";

  overlay.innerHTML = `
    <div style="background:#ffffff;color:#111827;max-width:420px;width:100%;padding:24px;border-radius:12px;box-shadow:0 12px 30px rgba(0,0,0,0.25);">
      <h2 style="margin:0 0 6px;font-size:1.25rem;">CajaJun — ${vencida ? "Renovación de tienda" : "Registro de tienda"}</h2>
      <p style="margin:0 0 14px;font-size:0.9rem;color:#374151;">
        ${mensaje}
      </p>
      <input
        id="cajaju-input-clave"
        type="text"
        placeholder="Identificador de acceso"
        autocomplete="off"
        style="width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #cbd5e1;border-radius:8px;font-size:0.95rem;margin-bottom:10px;"
      />
      <button
        id="cajaju-btn-activar"
        type="button"
        style="width:100%;padding:10px 14px;border:none;border-radius:8px;background:#1e3a8a;color:#ffffff;font-weight:600;cursor:pointer;font-size:0.95rem;"
      >
        Entrar a la tienda
      </button>
      <div id="cajaju-error-clave" style="color:#b91c1c;font-size:0.85rem;margin-top:8px;min-height:18px;"></div>
    </div>
  `;

  document.body.appendChild(overlay);

  const input = document.getElementById("cajaju-input-clave");
  const btn = document.getElementById("cajaju-btn-activar");
  const errorEl = document.getElementById("cajaju-error-clave");

  function validar() {
    const codigo = input.value.trim().toUpperCase();
    if (codigo === CLAVE_PERMANENTE.toUpperCase()) {
      activarLicencia("permanente");
      overlay.remove();
    } else if (
      codigo === CLAVE_MENSUAL.toUpperCase() ||
      codigo === "CAJUN-2027"
    ) {
      activarLicencia("mensual");
      overlay.remove();
    } else {
      errorEl.textContent = "Identificador no reconocido. Verifica e inténtalo de nuevo.";
    }
  }

  btn.addEventListener("click", validar);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") validar();
  });
  input.focus();
}

function configurarBloqueoEnPrimerBoton() {
  if (interceptadorBotonConfigurado) return;
  interceptadorBotonConfigurado = true;

  document.addEventListener(
    "click",
    (e) => {
      const licencia = obtenerEstadoLicencia();
      if (licencia.activa) return;

      const boton = e.target.closest("button");
      if (!boton) return;
      if (boton.closest("#cajaju-overlay-activacion")) return;

      e.preventDefault();
      e.stopPropagation();
      renderModalActivacionVisual(licencia.vencida);
    },
    true
  );
}

function pedirClave() {
  iniciarCajaJun();
  configurarBloqueoEnPrimerBoton();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", pedirClave);
} else {
  pedirClave();
}
