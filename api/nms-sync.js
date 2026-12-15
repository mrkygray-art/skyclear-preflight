// Acknowledge old QStash deliveries without accessing Redis or the FAA.
module.exports = (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  return res.status(200).json({ skipped: "Scheduled NOTAM sync disabled" });
};
