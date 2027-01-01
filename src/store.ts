import {
  DataSource,
  Entity,
  Column,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  Index,
} from "typeorm";
import {
  Injectable,
  ConflictException,
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { createClient } from "redis";
import {
  Command,
  State,
  commandsEqual,
  decide,
  opening,
  validateActionPayload,
  view,
} from "./folio";
import { collectionRevision, collection, archiveId, model } from "./evidence";
import { Counter, Gauge } from "prom-client";

@Entity()
export class Folio {
  @PrimaryColumn() id!: string;
  @Column("simple-json") state!: State;
}

@Entity()
@Index(["folio", "version"], { unique: true })
@Index(["folio", "key"], { unique: true })
export class Decision {
  @PrimaryGeneratedColumn() seq!: number;
  @Column() folio!: string;
  @Column() version!: number;
  @Column() actor!: string;
  @Column() key!: string;
  @Column("simple-json") command!: Command;
  @Column("simple-json") snapshot!: State;
  @Column() at!: string;
  @Column({ nullable: true, type: "varchar" }) requestId!: string;
  @Column({ nullable: true, type: "varchar" }) archive!: string;
  @Column({ nullable: true, type: "varchar" }) release!: string;
}

@Entity()
class Catalogue {
  @PrimaryColumn() id!: string;
  @Column("text") content!: string;
}
const url = process.env.DATABASE_URL;
const common = { entities: [Folio, Decision, Catalogue], synchronize: !url };
export const db = new DataSource(
  url
    ? {
        type: "postgres",
        url,
        extra: {
          max: 20,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 5000,
        },
        ...common,
      }
    : {
        type: "sqljs",
        location: process.env.DB_FILE || "palimpsest.sqlite",
        autoSave: true,
        ...common,
      },
);

export const hits = new Counter({
  name: "palimpsest_cache_reads_total",
  help: "Read path outcomes (hit, miss, bypass)",
  labelNames: ["result"],
});
export const commits = new Counter({
  name: "palimpsest_decisions_total",
  help: "Accepted archival decisions",
  labelNames: ["action"],
});
export const cacheUp = new Gauge({
  name: "palimpsest_cache_up",
  help: "Whether Redis cache is currently ready",
});
export const dbUp = new Gauge({
  name: "palimpsest_db_up",
  help: "Whether authoritative database is reachable",
});

export const cache = process.env.REDIS_URL
  ? createClient({
      url: process.env.REDIS_URL,
      disableOfflineQueue: true,
      socket: { reconnectStrategy: (retries) => Math.min(retries * 200, 3000) },
    })
  : null;

cache?.on("ready", () => {
  cacheUp.set(1);
});
cache?.on("end", () => {
  cacheUp.set(0);
});
cache?.on("error", () => {
  cacheUp.set(0);
  console.warn(JSON.stringify({ event: "cache_offline" }));
});

export function liveCacheKey(id: string) {
  return `palimpsest:${archiveId}:folio:${id}:live`;
}
export function versionCacheKey(id: string, cut: number) {
  return `palimpsest:${archiveId}:folio:${id}:v${cut}`;
}

export async function init() {
  await db.initialize();
  const content = JSON.stringify({ collection, model });
  const catalogue = db.getRepository(Catalogue);
  await catalogue
    .createQueryBuilder()
    .insert()
    .values({ id: "opening", content })
    .orIgnore()
    .execute();
  const frozen = await catalogue.findOneByOrFail({ id: "opening" });
  if (frozen.content !== content)
    throw Error(
      "Opening data differ from this database. Restore frozen data or select a fresh database.",
    );

  dbUp.set(1);
  cacheUp.set(0);
  if (cache) {
    void cache.connect().catch(() => {
      cacheUp.set(0);
      console.warn(JSON.stringify({ event: "cache_unavailable" }));
    });
  }
}

export async function checkDbHealth() {
  try {
    await db.query("SELECT 1");
    dbUp.set(1);
    return true;
  } catch {
    dbUp.set(0);
    return false;
  }
}

@Injectable()
export class Ledger {
  private tail = Promise.resolve();

  async listFolios() {
    try {
      const rows = await db.getRepository(Folio).find({ order: { id: "ASC" } });
      dbUp.set(1);
      return rows.map((r) => ({
        id: r.id,
        phase: r.state.phase,
        version: r.state.version,
        budget: r.state.budget,
        readings: r.state.readings.length,
        collectionRevision,
        modelVersion: model.version,
      }));
    } catch {
      dbUp.set(0);
      throw new ServiceUnavailableException(
        "Authoritative database unavailable",
      );
    }
  }

  async events(id: string) {
    try {
      const rows = await db
        .getRepository(Decision)
        .find({ where: { folio: id }, order: { version: "ASC" } });
      dbUp.set(1);
      return rows.map((e) => ({
        ...e,
        collectionRevision,
        modelVersion: model.version,
      }));
    } catch {
      dbUp.set(0);
      throw new ServiceUnavailableException(
        "Authoritative database unavailable",
      );
    }
  }

  async readWithMeta(id: string, cut?: number) {
    const isHistorical = cut !== undefined;
    if (!url) await this.tail;
    if (isHistorical && (!Number.isInteger(cut) || cut < 0)) {
      throw new BadRequestException("Unknown version");
    }

    let state: State;
    try {
      const found = await db.getRepository(Folio).findOneBy({ id });
      dbUp.set(1);
      state = found?.state ?? opening();
    } catch {
      dbUp.set(0);
      throw new ServiceUnavailableException(
        "Authoritative database unavailable",
      );
    }

    if (cut !== undefined && cut > state.version)
      throw new BadRequestException("Unknown version");
    const k = isHistorical
      ? versionCacheKey(id, cut)
      : liveCacheKey(id) + ":" + state.version;
    if (cache?.isReady) {
      const cached = await cache.get(k).catch(() => null);
      if (cached) {
        hits.inc({ result: "hit" });
        return { data: JSON.parse(cached), cache: "hit" as const };
      }
      hits.inc({ result: "miss" });
    } else {
      hits.inc({ result: "bypass" });
    }

    if (isHistorical) {
      if (cut > state.version) {
        throw new BadRequestException(
          `Unknown version ${cut}; latest version for ${id} is ${state.version}`,
        );
      }
      if (cut === 0) {
        state = opening();
      } else {
        const row = await db
          .getRepository(Decision)
          .findOneBy({ folio: id, version: cut });
        if (!row) {
          throw new BadRequestException(`Decision version ${cut} not found`);
        }
        state = row.snapshot;
      }
    }

    const data = view(state, id);
    if (cache?.isReady) {
      const ttl = isHistorical ? 300 : 20;
      await cache.set(k, JSON.stringify(data), { EX: ttl }).catch(() => null);
    }
    return {
      data,
      cache: cache?.isReady ? ("miss" as const) : ("bypass" as const),
    };
  }

  async read(id: string, cut?: number) {
    return (await this.readWithMeta(id, cut)).data;
  }

  async apply(id: string, c: Command, actor: string, requestId: string) {
    validateActionPayload(c);
    let replayed = false;
    const run = () =>
      db.transaction(async (manager) => {
        if (url) {
          // Bounded lock wait (5s) and transaction-scoped advisory lock per folio
          await manager.query("SET LOCAL lock_timeout = '5000'");
          await manager.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
            id,
          ]);
        }
        const repo = manager.getRepository(Folio);
        const journal = manager.getRepository(Decision);
        const prev = await journal.findOneBy({ folio: id, key: c.key });
        if (prev) {
          if (prev.actor !== actor || !commandsEqual(prev.command, c)) {
            throw new ConflictException(
              "Command key already used with different actor or payload",
            );
          }
          replayed = true;
          return view(prev.snapshot, id);
        }

        let folio = await repo.findOne({
          where: { id },
          ...(url ? { lock: { mode: "pessimistic_write" as const } } : {}),
        });
        if (!folio) folio = repo.create({ id, state: opening() });

        folio.state = decide(folio.state, c, actor);
        await repo.save(folio);
        await journal.insert({
          folio: id,
          version: folio.state.version,
          key: c.key,
          actor,
          command: c,
          requestId,
          archive: archiveId,
          release: process.env.RELEASE_ID || "local",
          snapshot: folio.state,
          at: new Date().toISOString(),
        });
        return view(folio.state, id);
      });

    let state;
    try {
      const op = url ? run() : this.tail.then(run);
      if (!url) {
        this.tail = op.then(
          () => {},
          () => {},
        );
      }
      state = await op;
      dbUp.set(1);
    } catch (err: unknown) {
      if (
        err instanceof ConflictException ||
        err instanceof BadRequestException ||
        (err as { status?: number })?.status
      ) {
        throw err;
      }
      dbUp.set(0);
      throw new ServiceUnavailableException("Authoritative database error");
    }

    if (!replayed) {
      commits.inc({ action: c.action });
      if (cache?.isReady) {
        await cache.del(liveCacheKey(id) + ":" + c.version).catch(() => null);
      }
    }
    return { data: state, replayed };
  }
}
