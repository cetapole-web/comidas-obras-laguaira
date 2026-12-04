JavaScript
export default async function handler(req, res) {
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
    const filterFormula = encodeURIComponent("{activa} = 1");
    const url = `https://api.airtable.com/v0/${baseId}/${tableName}?filterByFormula=${filterFormula}&sort[0][field]=nombre_obra&sort[0][direction]=asc`;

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
        error: data.error?.message || "Error consultando obras en Airtable"
      });
    }

    const obras = (data.records || []).map((record) => ({
      id: record.id,
      nombre_obra: record.fields.nombre_obra || "",
      referencia_ubicacion: record.fields.referencia_ubicacion || "",
      contacto_principal: record.fields.contacto_principal || "",
      condicion_pago: record.fields.condicion_pago || "contado"
    }));

    return res.status(200).json({ ok: true, obras });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: "Error interno al consultar obras"
    });
  }
}
