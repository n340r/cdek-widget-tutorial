import dotenv from "dotenv";
import express from "express";
import type { Request, Response } from "express";
import { cdekServiceHandler } from "./service";

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 3000);

app.use(express.text({ type: "*/*" }));

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }

  next();
});

app.get("/", (_req: Request, res: Response) => {
  res.send("OK");
});

app.all("/cdek-service", cdekServiceHandler);

app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});
