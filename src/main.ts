import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import {
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
  Module,
  Param,
  Query,
  Req,
  Res,
  Injectable,
  ExecutionContext,
  BadRequestException,
  UnauthorizedException,
  ServiceUnavailableException,
  ValidationPipe,
  Header,
} from "@nestjs/common";
import { static as files, Request, Response, NextFunction } from "express";
import { compare, hashSync } from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID, randomBytes } from "node:crypto";
import { hostname } from "node:os";
import {
  collectDefaultMetrics,
  register,
  Histogram,
  Counter,
} from "prom-client";
import { init, Ledger, cache, checkDbHealth } from "./store";
import { Command, Login } from "./folio";
import {
  collection,
  collectionRevision,
  model,
  recommend,
  analyse,
  explainArrangement,
  checkSubsetExplanation,
  Reading,
} from "./evidence";

const secret = process.env.JWT_SECRET || randomBytes(48).toString("hex");
if (
  process.env.DATABASE_URL &&
  (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)
)
  throw new Error("Set a shared signing key");

const credentials = new Map(
  ["curator", "examiner", "historian"].map((role) => {
    const pass = process.env[role.toUpperCase() + "_PASSWORD"];
    if (process.env.DATABASE_URL && !pass)
      throw new Error("Configure role passwords");
    return [role, hashSync(pass || role + "-local", 10)];
  }),
);

const auth = { issuer: "palimpsest", audience: "console" };
const latency = new Histogram({
  name: "palimpsest_http_seconds",
  help: "HTTP latency distribution",
  labelNames: ["method", "status"],
  buckets: [0.005, 0.02, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
});
const requestsTotal = new Counter({
  name: "palimpsest_http_requests_total",
  help: "Total HTTP requests handled",
  labelNames: ["method", "status_class"],
});
collectDefaultMetrics();

function parseOptionalInt(
  val: string | undefined,
  name: string,
): number | undefined {
  if (val === undefined || val === "") return undefined;
  const n = Number(val);
  if (!Number.isInteger(n) || n < 0)
    throw new BadRequestException(`Invalid ${name} parameter`);
  return n;
}

@Injectable()
class Session {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    try {
      const payload = jwt.verify(
        (req.headers.authorization || "").replace(/^Bearer /, ""),
        secret,
        { ...auth, algorithms: ["HS256"] },
      );
      req.actor = payload.sub;
    } catch {
      throw new UnauthorizedException("Invalid or expired session token");
    }
    if (req.params.id && !/^[a-z0-9-]{1,40}$/.test(req.params.id))
      throw new BadRequestException("Invalid folio identifier");
    return true;
  }
}

@Controller()
class Public {
  @Get("health")
  async health() {
    const dbOk = await checkDbHealth();
    if (!dbOk) {
      throw new ServiceUnavailableException({
        ok: false,
        node: hostname(),
        db: "unavailable",
        cache: cache?.isReady ? "ready" : "offline",
      });
    }
    return {
      ok: true,
      node: hostname(),
      db: "ok",
      cache: cache?.isReady ? "ready" : "offline",
      collection: collectionRevision,
      model: model.version,
    };
  }

  @Get("metrics")
  @Header("Content-Type", "text/plain; version=0.0.4")
  metrics() {
    return register.metrics();
  }

  @Post("login")
  async login(@Body() input: Login) {
    const hash = credentials.get(input.name);
    if (!hash || !(await compare(input.password, hash)))
      throw new UnauthorizedException("Invalid credentials");
    return {
      role: input.name,
      token: jwt.sign({}, secret, {
        ...auth,
        subject: input.name,
        expiresIn: "45m",
      }),
    };
  }
}

@Controller("api")
@UseGuards(Session)
class ConsoleApi {
  constructor(private readonly ledger: Ledger) {}

  @Get("collection")
  collection() {
    return { ...collection, revision: collectionRevision, model };
  }

  @Get("folios")
  folios() {
    return this.ledger.listFolios();
  }

  @Get("folio/:id/plan")
  async plan(@Param("id") id: string, @Query("at") at?: string) {
    const cut = parseOptionalInt(at, "at");
    const s = await this.ledger.read(id, cut);
    return recommend(s);
  }

  @Get("folio/:id/analysis")
  async analysis(
    @Param("id") id: string,
    @Query("at") at?: string,
    @Query("omit") omit?: string,
    @Query("allowance") allowance?: string,
  ) {
    const cut = parseOptionalInt(at, "at");
    const allow = parseOptionalInt(allowance, "allowance");
    const s = await this.ledger.read(id, cut);
    const omitted = new Set(
      (omit || "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
    );
    return analyse(
      s.readings.filter((r: Reading) => !omitted.has(r.test)),
      allow,
    );
  }

  @Post("folio/:id/explain")
  async explain(
    @Param("id") id: string,
    @Body() input: { tests: string[]; at?: number; allowance?: number },
  ) {
    if (!Array.isArray(input.tests))
      throw new BadRequestException("tests must be an array of inspection ids");
    const s = await this.ledger.read(id, input.at);
    return checkSubsetExplanation(input.tests, s.readings, input.allowance);
  }

  @Post("folio/:id/check")
  async check(
    @Param("id") id: string,
    @Body() input: { key: string; at?: number; allowance?: number },
  ) {
    if (!input || typeof input.key !== "string")
      throw new BadRequestException("key is required");
    const s = await this.ledger.read(id, input.at);
    return explainArrangement(input.key, s.readings, input.allowance);
  }

  @Get("folio/:id")
  async state(
    @Param("id") id: string,
    @Query("at") at: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cut = parseOptionalInt(at, "at");
    const result = await this.ledger.readWithMeta(id, cut);
    res.setHeader("X-Cache", result.cache);
    return result.data;
  }

  @Get("folio/:id/events")
  events(@Param("id") id: string) {
    return this.ledger.events(id);
  }

  @Get("folio/:id/export")
  async exportPackage(@Param("id") id: string) {
    const [live, events] = await Promise.all([
      this.ledger.read(id),
      this.ledger.events(id),
    ]);
    return {
      schema: "palimpsest-evidence-v1",
      exportedAt: new Date().toISOString(),
      folio: id,
      collectionRevision,
      model,
      opening: {
        collection,
        budget: collection.budget,
        allowance: collection.allowance,
      },
      latest: live,
      events,
    };
  }

  @Post("folio/:id")
  async command(
    @Param("id") id: string,
    @Body() c: Command,
    @Req() req: Request & { actor: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.ledger.apply(id, c, req.actor);
    res.setHeader("X-Idempotent-Replay", String(result.replayed));
    (req as Request & { auditOutcome?: Record<string, unknown> }).auditOutcome =
      {
        actor: req.actor,
        folio: id,
        action: c.action,
        key: c.key,
        version: result.data.version,
        replayed: result.replayed,
      };
    return result.data;
  }
}

@Module({ controllers: [Public, ConsoleApi], providers: [Session, Ledger] })
class App {}

async function main() {
  await init();
  const app = await NestFactory.create(App, {
    logger: ["error", "warn", "log"],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.use((req: Request, res: Response, next: NextFunction) => {
    const incoming = req.headers["x-request-id"];
    const request =
      typeof incoming === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(incoming)
        ? incoming
        : randomUUID();
    const stop = latency.startTimer();
    res.setHeader("X-Request-Id", request);
    res.setHeader("X-Node", hostname());
    res.on("finish", () => {
      const seconds = stop({
        method: req.method,
        status: String(res.statusCode),
      });
      const statusClass = `${Math.floor(res.statusCode / 100)}xx`;
      requestsTotal.inc({ method: req.method, status_class: statusClass });
      const audit = (
        req as Request & { auditOutcome?: Record<string, unknown> }
      ).auditOutcome;
      console.log(
        JSON.stringify({
          request,
          node: hostname(),
          method: req.method,
          path: req.path,
          status: res.statusCode,
          seconds: Number(seconds.toFixed(6)),
          ...(audit ?? {}),
        }),
      );
    });
    next();
  });
  app.use(files("public"));
  await app.listen(
    Number(process.env.PORT || 3000),
    process.env.HOST || "127.0.0.1",
  );
}
void main();
