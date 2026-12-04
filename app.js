const state = {
  obras: [],
  platos: [],
  cantidades: {}
};

const obraSelect = document.getElementById("obraSelect");
const menuContainer = document.getElementById("menuContainer");
const resumenItems = document.getElementById("resumenItems");
const totalUsdEl = document.getElementById("totalUsd");
const btnEnviarPedido = document.getElementById("btnEnviarPedido");
const mensajeEstado = document.getElementById("mensajeEstado");
const btnRastrear = document.getElementById("btnRastrear");
const codigoRastreo = document.getElementById("codigoRastreo");
const resultadoRastreo = document.getElementById("resultadoRastreo");

function mostrarMensaje(texto, tipo = "ok") {
  mensajeEstado.textContent = texto;
  mensajeEstado.className = `mensaje-estado ${tipo}`;
  mensajeEstado.classList.remove("hidden");
}

function cambiarCantidad(platoId, delta) {
  const actual = state.cantidades[platoId] || 0;
  const siguiente = Math.max(0, actual + delta);
  if (siguiente === 0) {
    delete state.cantidades[platoId];
  } else {
    state.cantidades[platoId] = siguiente;
  }
  renderMenu();
  renderResumen();
}

function renderObras() {
  if (!state.obras.length) {
    obraSelect.innerHTML = `<option value="">No hay obras activas</option>`;
    return;
  }
  obraSelect.innerHTML =
    `<option value="">Selecciona una obra...</option>` +
    state.obras
      .map(
        (o) =>
          `<option value="${o.id}">${o.nombre_obra}${o.referencia_ubicacion ? ` (${o.referencia_ubicacion})` : ""}</option>`
      )
      .join("");
}

function renderMenu() {
  if (!state.platos.length) {
    menuContainer.innerHTML = `<p class="muted">No hay platos disponibles en este momento.</p>`;
    return;
  }

  menuContainer.innerHTML = state.platos
    .map((p) => {
      const qty = state.cantidades[p.id] || 0;
      return `
        <article class="plato-card">
          <div>
            <div class="plato-dia">${p.dia_semana || p.fecha || "Menú"}</div>
            <h3>${p.nombre_plato}</h3>
            <p class="plato-desc">${p.descripcion || ""}</p>
          </div>
          <div>
            <div class="plato-precio">$${Number(p.precio_usd).toFixed(2)}</div>
            <div class="qty-controls">
              <button type="button" class="qty-btn" data-id="${p.id}" data-delta="-1">-</button>
              <strong>${qty}</strong>
              <button type="button" class="qty-btn" data-id="${p.id}" data-delta="1">+</button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  menuContainer.querySelectorAll(".qty-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      cambiarCantidad(btn.dataset.id, Number(btn.dataset.delta));
    });
  });
}

function renderResumen() {
  const seleccionados = state.platos.filter((p) => (state.cantidades[p.id] || 0) > 0);
  if (!seleccionados.length) {
    resumenItems.innerHTML = `<p class="muted">Aún no has agregado platos.</p>`;
    totalUsdEl.textContent = "$0.00";
    return;
  }

  let total = 0;
  resumenItems.innerHTML = seleccionados
    .map((p) => {
      const qty = state.cantidades[p.id];
      const subtotal = qty * Number(p.precio_usd);
      total += subtotal;
      return `
        <div class="resumen-item">
          <span>${qty}x ${p.nombre_plato}</span>
          <strong>$${subtotal.toFixed(2)}</strong>
        </div>
      `;
    })
    .join("");

  totalUsdEl.textContent = `$${total.toFixed(2)}`;
}

async function cargarDatosIniciales() {
  try {
    const [resObras, resMenu] = await Promise.all([
      fetch("/api/obras_final"),
      fetch("/api/menu")
    ]);
    const dataObras = await resObras.json();
    const dataMenu = await resMenu.json();

    if (dataObras.ok) {
      state.obras = dataObras.obras || [];
      renderObras();
    } else {
      obraSelect.innerHTML = `<option value="">Error cargando obras</option>`;
    }

    if (dataMenu.ok) {
      state.platos = dataMenu.platos || [];
      renderMenu();
    } else {
      menuContainer.innerHTML = `<p class="muted">No se pudo cargar el menú.</p>`;
    }
  } catch (err) {
    menuContainer.innerHTML = `<p class="muted">Error de conexión con el servidor.</p>`;
  }
}

btnEnviarPedido.addEventListener("click", async () => {
  mensajeEstado.classList.add("hidden");

  const obraId = obraSelect.value;
  const persona_recibe = document.getElementById("personaRecibe").value.trim();
  const modalidad = document.getElementById("modalidadSelect").value;
  const fecha_inicio_entrega = document.getElementById("fechaInicio").value;
  const franja_entrega = document.getElementById("franjaSelect").value;
  const metodo_pago = document.getElementById("metodoPago").value;
  const referencia_pago = document.getElementById("referenciaPago").value.trim();

  const items = Object.entries(state.cantidades).map(([platoId, cantidad]) => ({
    platoId,
    cantidad
  }));

  if (!obraId || !persona_recibe || !fecha_inicio_entrega || items.length === 0) {
    mostrarMensaje("Completa la obra, quién recibe, la fecha y al menos 1 plato.", "error");
    return;
  }

  btnEnviarPedido.disabled = true;
  btnEnviarPedido.textContent = "Enviando...";

  try {
    const res = await fetch("/api/pedidos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        obraId,
        persona_recibe,
        modalidad,
        fecha_inicio_entrega,
        franja_entrega,
        metodo_pago,
        referencia_pago,
        items
      })
    });

    const data = await res.json();
    if (res.ok && data.ok) {
      mostrarMensaje(
        `Pedido registrado: ${data.codigo_interno} · Total $${Number(data.total_pagar_usd).toFixed(2)}`,
        "ok"
      );
      state.cantidades = {};
      renderMenu();
      renderResumen();
      document.getElementById("pedidoForm").reset();
      renderObras();
    } else {
      mostrarMensaje(data.error || "No se pudo registrar el pedido.", "error");
    }
  } catch (err) {
    mostrarMensaje("Error de red al enviar el pedido.", "error");
  } finally {
    btnEnviarPedido.disabled = false;
    btnEnviarPedido.textContent = "Confirmar Pedido";
  }
});

btnRastrear.addEventListener("click", async () => {
  const codigo = codigoRastreo.value.trim();
  if (!codigo) return;

  resultadoRastreo.classList.remove("hidden");
  resultadoRastreo.textContent = "Buscando pedido...";

  try {
    const res = await fetch(`/api/pedidos?codigo=${encodeURIComponent(codigo)}`);
    const data = await res.json();
    if (res.ok && data.ok && data.pedido) {
      const p = data.pedido;
      resultadoRastreo.textContent = `${p.codigo_interno} · Estado: ${p.estado} · Recibe: ${p.persona_recibe} · Total: $${Number(p.total_pagar_usd).toFixed(2)}`;
    } else {
      resultadoRastreo.textContent = data.error || "No se encontró el código.";
    }
  } catch (err) {
    resultadoRastreo.textContent = "Error al consultar seguimiento.";
  }
});

cargarDatosIniciales();