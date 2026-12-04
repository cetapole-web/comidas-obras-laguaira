export default async function handler(req, res) {
  const apiKey = process.env.AIRTABLE_API_KEY;
  const baseId = process.env.AIRTABLE_BASE_ID;

  if (!apiKey || !baseId) {
    return res.status(500).json({
      ok: false,
      error: "Faltan configurar AIRTABLE_API_KEY o AIRTABLE_BASE_ID"
    });
  }

  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json"
  };

  if (req.method === "GET") {
    const codigo = String(req.query.codigo || "").trim();
    if (!codigo) {
      return res.status(400).json({ ok: false, error: "Falta referencia de seguimiento" });
    }

    try {
      const tablePedidos = encodeURIComponent("pedidos");
      const safeCodigo = codigo.replace(/"/g, '\\"');
      const formula = encodeURIComponent(`{codigo_interno} = "${safeCodigo}"`);
      const url = `https://api.airtable.com/v0/${baseId}/${tablePedidos}?filterByFormula=${formula}&maxRecords=1`;

      const response = await fetch(url, { headers });
      const data = await response.json();

      if (!response.ok || !data.records || data.records.length === 0) {
        return res.status(404).json({ ok: false, error: "Pedido no encontrado" });
      }

      const rec = data.records[0];
      return res.status(200).json({
        ok: true,
        pedido: {
          id: rec.id,
          codigo_interno: rec.fields.codigo_interno || "",
          persona_recibe: rec.fields.persona_recibe || "",
          modalidad: rec.fields.modalidad || "",
          fecha_inicio_entrega: rec.fields.fecha_inicio_entrega || "",
          franja_entrega: rec.fields.franja_entrega || "",
          metodo_pago: rec.fields.metodo_pago || "",
          total_pagar_usd: Number(rec.fields.total_pagar_usd || 0),
          estado: rec.fields.estado || "recibido"
        }
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: "Error consultando el pedido" });
    }
  }

  if (req.method === "POST") {
    try {
      const {
        obraId,
        persona_recibe,
        modalidad,
        fecha_inicio_entrega,
        franja_entrega,
        metodo_pago,
        referencia_pago,
        items
      } = req.body || {};

      if (!obraId || !persona_recibe || !modalidad || !fecha_inicio_entrega || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({
          ok: false,
          error: "Faltan datos obligatorios para registrar el pedido"
        });
      }

      const menuUrl = `https://api.airtable.com/v0/${baseId}/${encodeURIComponent("menu_semanal")}`;
      const menuRes = await fetch(menuUrl, { headers });
      const menuData = await menuRes.json();

      if (!menuRes.ok) {
        return res.status(500).json({ ok: false, error: "No se pudo verificar el menú" });
      }

      const mapaPlatos = new Map();
      for (const r of menuData.records || []) {
        mapaPlatos.set(r.id, {
          precio_usd: Number(r.fields.precio_usd || 0),
          disponible: Boolean(r.fields.disponible),
          fecha: r.fields.fecha || ""
        });
      }

      let totalPagarUsd = 0;
      const lineasValidadas = [];

      for (const item of items) {
        const cantidad = Number(item.cantidad || 0);
        if (cantidad <= 0) continue;

        const infoPlato = mapaPlatos.get(item.platoId);
        if (!infoPlato || !infoPlato.disponible) {
          return res.status(400).json({
            ok: false,
            error: "Uno de los platos seleccionados ya no está disponible"
          });
        }

        totalPagarUsd += infoPlato.precio_usd * cantidad;
        lineasValidadas.push({
          platoId: item.platoId,
          fecha_consumo: item.fecha_consumo || infoPlato.fecha || fecha_inicio_entrega,
          cantidad,
          precio_unitario_usd: infoPlato.precio_usd,
          notas_plato: String(item.notas_plato || "").trim()
        });
      }

      if (lineasValidadas.length === 0) {
        return res.status(400).json({ ok: false, error: "Selecciona al menos 1 plato" });
      }

      const codigoInterno = `ORD-${Date.now().toString(36).toUpperCase()}`;

      const pedidosUrl = `https://api.airtable.com/v0/${baseId}/${encodeURIComponent("pedidos")}`;
      const pedidoRes = await fetch(pedidosUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          records: [
            {
              fields: {
                codigo_interno: codigoInterno,
                obra: [obraId],
                persona_recibe: String(persona_recibe).trim(),
                modalidad,
                fecha_inicio_entrega,
                franja_entrega: franja_entrega || "12:00 PM - 12:30 PM",
                metodo_pago: metodo_pago || "transferencia",
                referencia_pago: String(referencia_pago || "").trim(),
                total_pagar_usd: Number(totalPagarUsd.toFixed(2)),
                estado: "recibido"
              }
            }
          ]
        })
      });

      const pedidoData = await pedidoRes.json();
      if (!pedidoRes.ok || !pedidoData.records?.[0]?.id) {
        return res.status(500).json({
          ok: false,
          error: pedidoData.error?.message || "No se pudo crear el pedido en Airtable"
        });
      }

      const nuevoPedidoId = pedidoData.records[0].id;

      const detalleUrl = `https://api.airtable.com/v0/${baseId}/${encodeURIComponent("detalle_pedido")}`;
      for (let i = 0; i < lineasValidadas.length; i += 10) {
        const lote = lineasValidadas.slice(i, i + 10).map((linea) => ({
          fields: {
            pedido: [nuevoPedidoId],
            plato: [linea.platoId],
            fecha_consumo: linea.fecha_consumo,
            cantidad: linea.cantidad,
            precio_unitario_usd: linea.precio_unitario_usd,
            notas_plato: linea.notas_plato
          }
        }));

        const detRes = await fetch(detalleUrl, {
          method: "POST",
          headers,
          body: JSON.stringify({ records: lote })
        });

        if (!detRes.ok) {
          const detErr = await detRes.json();
          return res.status(500).json({
            ok: false,
            error: detErr.error?.message || "Pedido creado pero falló guardar el detalle"
          });
        }
      }

      return res.status(200).json({
        ok: true,
        codigo_interno: codigoInterno,
        total_pagar_usd: Number(totalPagarUsd.toFixed(2))
      });
    } catch (err) {
      return res.status(500).json({ ok: false, error: "Error interno procesando el pedido" });
    }
  }

  return res.status(405).json({ ok: false, error: "Método no permitido" });
}