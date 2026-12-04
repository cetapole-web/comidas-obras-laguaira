Jmodule.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Método no permitido" });
  }

  const apiKey = process.env.AIRTABLE_API_KEY;
  const baseId = process.env.AIRTABLE_BASE_ID;

  if (!apiKey || !baseId) {
    return res.status(500).json({
      ok: false,
      error: "Faltan configurar AIRTABLE_API_KEY o AIRTABLE_BASE_ID"
    });
  }

  try {
    const tableName = encodeURIComponent("obras");
    const url = `https://api.airtable.com/v0/${baseId}/${tableName}`;

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      }
    });

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        ok: false,
        error: data.error?.message || "Error consultando obras en Airtable",
        airtableType: data.error?.type || null
      });
    }

    const records = data.records || [];

    const activas = records.filter((r) => {
      const val = r.fields?.activa;
      if (val === undefined || val === null) return true;
      if (typeof val === "boolean") return val;
      if (typeof val === "number") return val === 1;
      const str = String(val).trim().toLowerCase();
      return str === "true" || str === "1" || str === "activa" || str === "activo" || str === "si" || str === "sí";
    });

    const listaBase = activas.length > 0 ? activas : records;

    const obras = listaBase
      .map((record) => {
        const f = record.fields || {};
        return {
          id: record.id,
          nombre_obra: f.nombre_obra || f.Nombre || f.obra || f.Obra || "Obra sin nombre",
          referencia_ubicacion: f.referencia_ubicacion || f.ubicacion || f.Ubicacion || "",
          contacto_principal: f.contacto_principal || f.contacto || "",
          condicion_pago: f.condicion_pago || "contado"
        };
      })
      .sort((a, b) => a.nombre_obra.localeCompare(b.nombre_obra, "es"));

    return res.status(200).json({ ok: true, obras });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || "Error interno al consultar obras"
    });
  }
};
