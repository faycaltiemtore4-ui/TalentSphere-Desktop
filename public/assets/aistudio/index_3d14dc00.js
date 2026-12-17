// index.js
const express = require("express");
const cors = require("cors");
const config = require("./config");
const { connectDB } = require("./db");
const { startMQTT } = require("./mqtt");
const { routeMessage } = require("./handlers");
const authHybrid = require("./middleware/authHybrid");

const app = express();
app.use(cors());
app.use(express.json());

app.use("/", require("./routes/health"));
app.use("/api", require("./routes/auth")); // Public

app.use("/api", authHybrid); // Protégé (Clé API ou JWT)
app.use("/api", require("./routes/entreprises"));
app.use("/api", require("./routes/sites"));
app.use("/api", require("./routes/departements"));
app.use("/api", require("./routes/pointeuses"));
app.use("/api", require("./routes/employes"));
app.use("/api", require("./routes/pointages"));
app.use("/api", require("./routes/admin"));
app.use("/api", require("./routes/horaires"));
app.use("/api", require("./routes/joursFeries"));
app.use("/api", require("./routes/presences"));

app.listen(config.PORT, "0.0.0.0", () =>
  console.log(`🌍 Serveur Web sur le port ${config.PORT}`),
);

connectDB()
  .then(() => startMQTT(routeMessage))
  .catch((err) => {
    console.error("❌ Démarrage impossible :", err.message);
    process.exit(1);
  });

process.on("unhandledRejection", (e) =>
  console.error("unhandledRejection :", e),
);
