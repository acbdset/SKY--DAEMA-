require("dotenv").config();
const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const MAX_AMOUNT = 10000000;
const DB_FILE = path.join(__dirname, "db.json");

app.use(cors());
app.use(express.json({ limit: "10mb" }));

function defaultState() {
  return {
    maxAmount: MAX_AMOUNT,
    capital: 5000,
    autoRestockQty: 1,
    renderAppLink: "",
    vtuDashboardUrl: "",
    oga: {
      name: "Ọ̀gá SKY DAEMA",
      regCode: "SKY-OGA-2026",
      accessPassword: "SkyOga#2026!",
      whatsapp: "07069344855",
      monnifyAccount: "6011000001",
      loginPassword: null,
      registered: false,
      livePhoto: null
    },
    issuedWorkers: [],
    catalog: {
      mtn: {
        data: [
          { id: "mtn-500", name: "500MB SME", price: 250, stock: 20 },
          { id: "mtn-1gb", name: "1GB SME", price: 450, stock: 20 },
          { id: "mtn-2gb", name: "2GB SME", price: 900, stock: 15 },
          { id: "mtn-10m", name: "Enterprise Bulk ₦10,000,000", price: 10000000, stock: 10 }
        ],
        airtime: [
          { id: "mtn-a100", name: "₦100", price: 100, stock: 40 },
          { id: "mtn-a200", name: "₦200", price: 200, stock: 30 },
          { id: "mtn-a500", name: "₦500", price: 500, stock: 20 }
        ]
      },
      airtel: {
        data: [{ id: "air-1gb", name: "1GB CG", price: 450, stock: 15 }],
        airtime: [{ id: "air-a100", name: "₦100", price: 100, stock: 25 }]
      },
      glo: {
        data: [{ id: "glo-1gb", name: "1GB CG", price: 420, stock: 15 }],
        airtime: [{ id: "glo-a100", name: "₦100", price: 100, stock: 25 }]
      },
      "9mobile": {
        data: [{ id: "9m-1gb", name: "1GB SME", price: 350, stock: 15 }],
        airtime: [{ id: "9m-a100", name: "₦100", price: 100, stock: 25 }]
      }
    },
    salesLogs: [],
    statements: [],
    messages: [],
    otps: {}
  };
}

function readDB() {
  try {
    if (!fs.existsSync(DB_FILE)) {
      const init = defaultState();
      fs.writeFileSync(DB_FILE, JSON.stringify(init, null, 2));
      return init;
    }
    const raw = fs.readFileSync(DB_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return {
      ...defaultState(),
      ...parsed,
      oga: { ...defaultState().oga, ...(parsed.oga || {}) }
    };
  } catch (err) {
    return defaultState();
  }
}

function writeDB(data) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
  } catch (err) {
    console.error("Error writing db.json:", err.message);
  }
}

function isValidAmount(amount) {
  const num = Number(amount);
  return Number.isFinite(num) && num > 0 && num <= MAX_AMOUNT;
}

// Optional API key check if SKY_API_KEY is configured in environment variables
app.use("/api", (req, res, next) => {
  const requiredKey = (process.env.SKY_API_KEY || "").trim();
  if (!requiredKey) return next();
  const provided = String(req.header("x-sky-api-key") || "").trim();
  if (provided !== requiredKey) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }
  next();
});

app.get("/health", (req, res) => {
  res.json({ ok: true, service: "sky-daema-backend", maxAmount: MAX_AMOUNT });
});

app.get("/api/state", (req, res) => {
  const db = readDB();
  const { otps, ...safeState } = db;
  res.json(safeState);
});

app.post("/api/auth/register", (req, res) => {
  const { regCode, accessCode, loginPassword, livePhoto } = req.body || {};
  const code = String(regCode || "").trim().toUpperCase();
  if (!code || !loginPassword) {
    return res.status(400).json({ ok: false, error: "Missing registration details" });
  }

  const db = readDB();
  if (code === db.oga.regCode && accessCode === db.oga.accessPassword) {
    db.oga.loginPassword = String(loginPassword);
    db.oga.registered = true;
    if (livePhoto) db.oga.livePhoto = livePhoto;
    db.statements.unshift({
      id: "ST-" + Date.now(),
      type: "OGA_REG",
      text: `Ọ̀gá (${db.oga.regCode}) forúkọsílẹ̀ lórí backend.`,
      timestamp: new Date().toISOString()
    });
    writeDB(db);
    return res.json({ ok: true, role: "oga" });
  }

  const worker = db.issuedWorkers.find(
    (w) => String(w.regCode).toUpperCase() === code && w.enginePassword === accessCode
  );
  if (!worker) {
    return res.status(401).json({ ok: false, error: "Invalid credentials" });
  }

  worker.loginPassword = String(loginPassword);
  worker.registered = true;
  if (livePhoto) worker.livePhoto = livePhoto;
  db.statements.unshift({
    id: "ST-" + Date.now(),
    type: "WORKER_REG",
    text: `Worker ${worker.name} (${worker.regCode}) forúkọsílẹ̀ lórí backend.`,
    timestamp: new Date().toISOString()
  });
  writeDB(db);
  return res.json({ ok: true, role: "worker" });
});

app.post("/api/auth/login", (req, res) => {
  const { regCode, password } = req.body || {};
  const code = String(regCode || "").trim().toUpperCase();
  const pass = String(password || "");
  const db = readDB();

  const ogaMatch =
    code === db.oga.regCode &&
    (pass === db.oga.accessPassword || (db.oga.loginPassword && pass === db.oga.loginPassword));
  if (ogaMatch) {
    return res.json({ ok: true, role: "oga", name: db.oga.name, regCode: db.oga.regCode });
  }

  const worker = db.issuedWorkers.find((w) => String(w.regCode).toUpperCase() === code);
  if (worker && (pass === worker.enginePassword || (worker.loginPassword && pass === worker.loginPassword))) {
    return res.json({ ok: true, role: "worker", name: worker.name, regCode: worker.regCode });
  }

  return res.status(401).json({ ok: false, error: "Invalid login" });
});

app.post("/api/auth/send-otp", (req, res) => {
  const { regCode, whatsapp, otp } = req.body || {};
  const code = String(regCode || "").trim().toUpperCase();
  if (!code || !otp) {
    return res.status(400).json({ ok: false, error: "Missing OTP fields" });
  }
  const db = readDB();
  db.otps[code] = {
    whatsapp: String(whatsapp || ""),
    otp: String(otp),
    expiresAt: Date.now() + 10 * 60 * 1000
  };
  writeDB(db);
  return res.json({ ok: true });
});

app.post("/api/auth/reset-password", (req, res) => {
  const { regCode, newPassword } = req.body || {};
  const code = String(regCode || "").trim().toUpperCase();
  if (!code || !newPassword || String(newPassword).length < 4) {
    return res.status(400).json({ ok: false, error: "Invalid reset payload" });
  }
  const db = readDB();
  if (code === db.oga.regCode) {
    db.oga.loginPassword = String(newPassword);
    db.oga.accessPassword = String(newPassword);
  } else {
    const worker = db.issuedWorkers.find((w) => String(w.regCode).toUpperCase() === code);
    if (!worker) return res.status(404).json({ ok: false, error: "Worker not found" });
    worker.loginPassword = String(newPassword);
  }
  delete db.otps[code];
  writeDB(db);
  return res.json({ ok: true });
});

app.post("/api/vtu/deliver", (req, res) => {
  const {
    phone,
    network = "mtn",
    service = "data",
    planId,
    planName,
    amount,
    restockIncrement,
    paymentType = "TRANSFER",
    paymentRef = "",
    actorCode = "",
    actorName = "",
    actorRole = "worker"
  } = req.body || {};

  if (!/^[0-9]{11}$/.test(String(phone || "")) || !isValidAmount(amount)) {
    return res.status(400).json({ ok: false, success: false, error: "Invalid phone or amount (max ₦10,000,000)" });
  }

  const db = readDB();
  const net = String(network).toLowerCase();
  const srv = String(service).toLowerCase();
  const list = (db.catalog[net] && db.catalog[net][srv]) || [];
  const item = list.find((p) => p.id === planId || p.name === planName);

  const restockAdd = Math.max(0, Number(restockIncrement ?? db.autoRestockQty ?? 0));
  if (item) {
    item.stock = Math.max(0, Number(item.stock || 0) - 1 + restockAdd);
  }

  const numAmount = Number(amount);
  const upperPay = String(paymentType).toUpperCase();
  if (actorRole === "worker" && upperPay === "CASH_PAYMENT") {
    const worker = db.issuedWorkers.find((w) => String(w.regCode).toUpperCase() === String(actorCode).toUpperCase());
    if (worker) {
      worker.cashSoldToday = Number(worker.cashSoldToday || 0) + numAmount;
    }
  }

  const saleEntry = {
    id: "SALE-" + Date.now(),
    phone: String(phone),
    network: net,
    service: srv,
    planId: item ? item.id : planId || null,
    planName: item ? item.name : planName || "Custom",
    amount: numAmount,
    restockIncrement: restockAdd,
    paymentType: upperPay,
    paymentRef,
    actorCode,
    actorName,
    actorRole,
    timestamp: new Date().toISOString()
  };

  db.salesLogs.unshift(saleEntry);
  db.statements.unshift({
    id: "ST-" + Date.now(),
    type: upperPay,
    text: `${actorName} (${actorCode}) tà ${net.toUpperCase()} ${saleEntry.planName} ₦${numAmount.toLocaleString()} sí ${phone} [${upperPay}] • Stock +${restockAdd}.`,
    timestamp: saleEntry.timestamp
  });

  writeDB(db);
  return res.json({ ok: true, success: true, sale: saleEntry });
});

app.post("/api/remit", (req, res) => {
  const { regCode, amount } = req.body || {};
  const code = String(regCode || "").trim().toUpperCase();
  if (!code || !isValidAmount(amount)) {
    return res.status(400).json({ ok: false, error: "Invalid worker or amount" });
  }

  const db = readDB();
  const worker = db.issuedWorkers.find((w) => String(w.regCode).toUpperCase() === code);
  if (!worker) {
    return res.status(404).json({ ok: false, error: "Worker not found" });
  }

  let rem = Number(amount);
  const prior = Number(worker.priorBalanceOwed || 0);
  if (prior > 0) {
    const used = Math.min(prior, rem);
    worker.priorBalanceOwed = prior - used;
    rem -= used;
  }
  if (rem > 0) {
    worker.cashRemittedToday = Number(worker.cashRemittedToday || 0) + rem;
  }

  db.statements.unshift({
    id: "REM-" + Date.now(),
    type: "REMIT",
    text: `${worker.name} (${worker.regCode}) san ₦${Number(amount).toLocaleString()} wọlé. Gbèsè tó kù: ₦${Number(worker.priorBalanceOwed).toLocaleString()}.`,
    timestamp: new Date().toISOString()
  });

  writeDB(db);
  return res.json({ ok: true, worker });
});

app.post("/api/stock/upsert", (req, res) => {
  const { network = "mtn", service = "data", name, price, qty, autoRestockQty } = req.body || {};
  const net = String(network).toLowerCase();
  const srv = String(service).toLowerCase();

  if (!name || !isValidAmount(price) || !Number.isFinite(Number(qty)) || Number(qty) <= 0) {
    return res.status(400).json({ ok: false, error: "Invalid stock payload" });
  }

  const db = readDB();
  if (typeof autoRestockQty === "number" && Number.isFinite(autoRestockQty)) {
    db.autoRestockQty = Math.max(0, Math.min(10000, autoRestockQty));
  }
  if (!db.catalog[net]) db.catalog[net] = { data: [], airtime: [] };
  if (!Array.isArray(db.catalog[net][srv])) db.catalog[net][srv] = [];

  const list = db.catalog[net][srv];
  const existing = list.find((i) => String(i.name).toLowerCase() === String(name).toLowerCase());
  if (existing) {
    existing.stock = Number(existing.stock || 0) + Number(qty);
    existing.price = Number(price);
  } else {
    list.push({
      id: `${net}-${srv}-${Date.now()}`,
      name: String(name),
      price: Number(price),
      stock: Number(qty)
    });
  }

  writeDB(db);
  return res.json({ ok: true, catalog: db.catalog, autoRestockQty: db.autoRestockQty });
});

app.post("/api/workers/issue", (req, res) => {
  const workerObj = req.body || {};
  if (!workerObj.regCode || !workerObj.name) {
    return res.status(400).json({ ok: false, error: "Missing worker details" });
  }
  const db = readDB();
  const exists = db.issuedWorkers.some(
    (w) => String(w.regCode).toUpperCase() === String(workerObj.regCode).toUpperCase()
  );
  if (!exists) {
    db.issuedWorkers.push(workerObj);
    writeDB(db);
  }
  return res.json({ ok: true, worker: workerObj });
});

app.post("/api/messages", (req, res) => {
  const { from, to, text } = req.body || {};
  if (!text) return res.status(400).json({ ok: false, error: "Empty message" });
  const db = readDB();
  const msg = {
    id: "MSG-" + Date.now(),
    from: String(from || "SYSTEM"),
    to: String(to || "ALL"),
    text: String(text),
    timestamp: new Date().toLocaleString()
  };
  db.messages.unshift(msg);
  writeDB(db);
  return res.json({ ok: true, message: msg });
});

app.post("/api/config/sync", (req, res) => {
  const { renderAppLink, vtuDashboardUrl, autoRestockQty } = req.body || {};
  const db = readDB();
  if (typeof renderAppLink === "string") db.renderAppLink = renderAppLink;
  if (typeof vtuDashboardUrl === "string") db.vtuDashboardUrl = vtuDashboardUrl;
  if (typeof autoRestockQty === "number" && Number.isFinite(autoRestockQty)) {
    db.autoRestockQty = Math.max(0, Math.min(10000, autoRestockQty));
  }
  writeDB(db);
  return res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`SKY DAEMA backend running on port ${PORT}`);
});
