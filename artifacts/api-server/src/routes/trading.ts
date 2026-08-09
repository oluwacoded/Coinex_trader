import { Router, type IRouter } from "express";
import {
  GetTradingLogsResponse,
  GetTradingStatusResponse,
  StartTradingBotBody,
  StartTradingBotResponse,
  StopTradingBotResponse,
  UpdateTradingSettingsBody,
  UpdateTradingSettingsResponse,
} from "@workspace/api-zod";

type TradingState = "stopped" | "running" | "paused" | "blocked";
type TradingMode = "paper" | "live";

type TradingLog = {
  id: string;
  timestamp: string;
  level: "info" | "success" | "warn" | "error";
  message: string;
};

type TradingStatus = {
  state: TradingState;
  mode: TradingMode;
  exchange: string;
  connected: boolean;
  balance: number;
  startingBalance: number;
  currentPnl: number;
  dailyLoss: number;
  maxDailyLoss: number;
  riskPerTrade: number;
  openPositions: [];
  agents: Array<{
    name: string;
    label: string;
    state: string;
    score: number;
    summary: string;
  }>;
  lastDecision: string | null;
  lastDecisionReason: string | null;
  updatedAt: string;
};

const router: IRouter = Router();
const logs: TradingLog[] = [];
let sequence = 0;
let loop: NodeJS.Timeout | undefined;

const status: TradingStatus = {
  state: "stopped",
  mode: "paper",
  exchange: "CoinEx",
  connected: false,
  balance: 0,
  startingBalance: 0,
  currentPnl: 0,
  dailyLoss: 0,
  maxDailyLoss: 3,
  riskPerTrade: 0.5,
  openPositions: [],
  agents: [],
  lastDecision: null,
  lastDecisionReason: null,
  updatedAt: new Date().toISOString(),
};

function addLog(
  level: TradingLog["level"],
  message: string,
): TradingLog {
  const item: TradingLog = {
    id: `event-${++sequence}`,
    timestamp: new Date().toISOString(),
    level,
    message,
  };
  logs.push(item);
  if (logs.length > 100) logs.shift();
  status.updatedAt = item.timestamp;
  return item;
}

function setAgents() {
  status.agents = [
    {
      name: "market-structure",
      label: "Market structure",
      state: "standby",
      score: 0,
      summary: "Waiting for a verified CoinEx market feed.",
    },
    {
      name: "technical",
      label: "Technical analysis",
      state: "standby",
      score: 0,
      summary: "Indicators are not evaluated until live market data is available.",
    },
    {
      name: "momentum",
      label: "Momentum",
      state: "standby",
      score: 0,
      summary: "No momentum score has been invented without exchange data.",
    },
    {
      name: "risk",
      label: "Risk guard",
      state: "ready",
      score: 10,
      summary: `${status.riskPerTrade}% per trade; ${status.maxDailyLoss}% daily loss ceiling.`,
    },
    {
      name: "devils-advocate",
      label: "Devil's advocate",
      state: "blocking",
      score: 10,
      summary: "Would block an order until the exchange connection is verified.",
    },
  ];
}

function snapshot(): TradingStatus {
  return {
    ...status,
    openPositions: [],
    agents: status.agents.map((agent) => ({ ...agent })),
  };
}

function runLoopTick() {
  if (status.state !== "running") return;
  addLog("info", "Scanning CoinEx markets...");
  addLog(
    "warn",
    "No verified market feed is connected. Decision engine returned NO TRADE.",
  );
  status.lastDecision = "NO TRADE";
  status.lastDecisionReason =
    "The bot will not invent a setup or place an order without verified exchange market data.";
  status.agents = status.agents.map((agent) => ({
    ...agent,
    state:
      agent.name === "risk" || agent.name === "devils-advocate"
        ? agent.state
        : "waiting",
  }));
  status.updatedAt = new Date().toISOString();
}

function stopLoop() {
  if (loop) clearInterval(loop);
  loop = undefined;
}

router.get("/trading/status", (_req, res) => {
  res.json(GetTradingStatusResponse.parse(snapshot()));
});

router.get("/trading/logs", (_req, res) => {
  res.json(GetTradingLogsResponse.parse([...logs].reverse()));
});

router.post("/trading/start", (req, res) => {
  const input = StartTradingBotBody.parse(req.body);

  if (input.mode === "live") {
    status.state = "blocked";
    status.mode = "live";
    setAgents();
    addLog(
      "error",
      "Live trading blocked: CoinEx credentials and a verified execution adapter are not configured.",
    );
    res.status(409).json({
      error:
        "Live trading is unavailable until a server-side CoinEx connection is configured.",
    });
    return;
  }

  if (!input.acknowledgeRisk) {
    res.status(409).json({ error: "Risk acknowledgement is required." });
    return;
  }

  status.mode = "paper";
  status.state = "running";
  status.connected = false;
  status.balance = 0;
  status.startingBalance = 0;
  status.currentPnl = 0;
  status.dailyLoss = 0;
  status.lastDecision = null;
  status.lastDecisionReason = null;
  setAgents();
  addLog("success", "Paper trading loop started.");
  addLog(
    "warn",
    "No orders will be sent. Connect CoinEx on the server before requesting live mode.",
  );
  stopLoop();
  loop = setInterval(runLoopTick, 12000);
  res.json(StartTradingBotResponse.parse(snapshot()));
});

router.post("/trading/stop", (_req, res) => {
  stopLoop();
  status.state = "stopped";
  addLog("info", "Trading loop stopped by operator.");
  res.json(StopTradingBotResponse.parse(snapshot()));
});

router.patch("/trading/settings", (req, res) => {
  const input = UpdateTradingSettingsBody.parse(req.body);
  if (input.mode) status.mode = input.mode;
  if (input.riskPerTrade !== undefined) status.riskPerTrade = input.riskPerTrade;
  if (input.maxDailyLoss !== undefined) status.maxDailyLoss = input.maxDailyLoss;
  setAgents();
  addLog("info", "Risk settings updated.");
  res.json(UpdateTradingSettingsResponse.parse(snapshot()));
});

addLog("info", "Control room ready. Paper mode is the default.");

export default router;