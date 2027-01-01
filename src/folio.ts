import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import {
  IsString,
  Length,
  Matches,
  Min,
  IsOptional,
  IsInt,
  IsIn,
} from "class-validator";
import {
  Position,
  collection,
  collectionRevision,
  model,
  analyse,
  remaining,
  consumedInventory,
  buildMuseumLabel,
} from "./evidence";

export class Login {
  @IsString() @Length(1, 80) name!: string;
  @IsString() @Length(1, 120) password!: string;
}

export class Command {
  @Matches(/^[A-Za-z0-9_-]{1,80}$/) key!: string;
  @IsInt() @Min(0) version!: number;
  @IsIn(["open", "authorise", "record", "revise", "submit", "publish"])
  action!: string;
  @IsOptional() @IsString() @Length(1, 20) test?: string;
  @IsOptional() @IsIn(["yes", "no", "blank"]) answer?: string;
  @IsOptional() @IsString() @Length(1, 400) reason?: string;
}

export type State = Position & {
  phase: string;
  version: number;
  pending: string;
};

export function opening(): State {
  return {
    phase: "Sealed",
    version: 0,
    pending: "",
    budget: collection.budget,
    readings: [],
  };
}

export function validateActionPayload(c: Command) {
  switch (c.action) {
    case "open":
    case "submit":
    case "publish":
      if (
        c.test !== undefined ||
        c.answer !== undefined ||
        c.reason !== undefined
      ) {
        throw new BadRequestException(
          `Action "${c.action}" does not accept test, answer, or reason fields`,
        );
      }
      break;
    case "authorise":
      if (!c.test)
        throw new BadRequestException('Action "authorise" requires test');
      if (c.answer !== undefined || c.reason !== undefined)
        throw new BadRequestException(
          'Action "authorise" does not accept answer or reason fields',
        );
      break;
    case "record":
      if (!c.test || !c.answer)
        throw new BadRequestException(
          'Action "record" requires test and answer',
        );
      if (c.reason !== undefined)
        throw new BadRequestException(
          'Action "record" does not accept a reason field',
        );
      break;
    case "revise":
      if (!c.test || !c.answer || !c.reason?.trim())
        throw new BadRequestException(
          'Action "revise" requires test, answer, and a nonempty reason',
        );
      break;
    default:
      throw new BadRequestException("Unknown action");
  }
}

export function canonicalCommand(c: Command) {
  const out: Record<string, unknown> = {
    action: c.action,
    version: c.version,
  };
  if (c.test !== undefined) out.test = c.test;
  if (c.answer !== undefined) out.answer = c.answer;
  if (c.reason !== undefined) out.reason = c.reason;
  return out;
}

export function commandsEqual(a: Command, b: Command): boolean {
  return (
    JSON.stringify(canonicalCommand(a)) === JSON.stringify(canonicalCommand(b))
  );
}

export function decide(before: State, c: Command, actor: string) {
  validateActionPayload(c);
  const role =
    c.action === "record" || c.action === "revise"
      ? "examiner"
      : c.action === "publish"
        ? "historian"
        : "curator";
  if (actor !== role)
    throw new ForbiddenException(`Only ${role} may perform "${c.action}"`);
  if (before.phase === "Published")
    throw new ConflictException("Published folio is immutable");
  if (c.version !== before.version)
    throw new ConflictException(
      `Version conflict: expected ${before.version}, received ${c.version}`,
    );

  const s = structuredClone(before);
  if (s.phase === "Sealed" && c.action === "open") {
    s.phase = "Study";
  } else if (s.phase === "Study" && c.action === "authorise") {
    const currentFinding = analyse(s.readings);
    if (currentFinding.verdict === "Conflict") {
      throw new ConflictException(
        "New authorisations are suspended during Conflict; inspect or revise evidence first",
      );
    }
    const t = remaining(s).find((item) => item.id === c.test);
    if (!t) throw new ConflictException("Inspection unavailable");
    s.pending = t.id;
    s.budget -= t.cost;
    s.phase = "Pending";
  } else if (s.phase === "Pending" && c.action === "record") {
    if (!c.answer || c.test !== s.pending)
      throw new ConflictException("Check pending inspection");
    if (c.answer === "blank" && s.readings.some((r) => r.answer === "blank")) {
      throw new ConflictException(
        "Blank allowance exhausted: at most one blank reading may occur per folio",
      );
    }
    s.readings.push({ test: s.pending, answer: c.answer, revision: 1 });
    s.pending = "";
    s.phase = "Study";
  } else if (s.phase === "Study" && c.action === "revise") {
    const r = s.readings.find((x) => x.test === c.test);
    if (!r) throw new ConflictException("Reading not found");
    if (r.answer === "blank") {
      throw new ConflictException(
        "A blank reading cannot be turned into evidence by transcription",
      );
    }
    if (c.answer !== "yes" && c.answer !== "no") {
      throw new BadRequestException("Revised answer must be yes or no");
    }
    if (c.answer === r.answer) {
      throw new ConflictException(
        "Revision must change the reading to the opposite answer",
      );
    }
    const reason = c.reason?.trim();
    if (!reason) {
      throw new BadRequestException(
        "A nonempty reason is required for revision",
      );
    }
    r.answer = c.answer;
    r.revision++;
    r.reason = reason;
    r.revisedBy = actor;
  } else if (c.action === "submit" && s.phase === "Study") {
    s.phase = "Review";
  } else if (c.action === "publish" && s.phase === "Review") {
    s.phase = "Published";
  } else {
    throw new ConflictException(
      `Action "${c.action}" is unavailable in phase "${s.phase}"`,
    );
  }
  s.version++;
  return s;
}

export function view(s: State, folioId = "") {
  const finding = analyse(s.readings);
  const inv = consumedInventory(s);
  return {
    ...s,
    folio: folioId,
    available:
      s.pending || finding.verdict === "Conflict"
        ? []
        : remaining(s).map((t) => t.id),
    consumedPatches: inv.consumedPatches,
    blankUsed: inv.blankUsed,
    collectionName: collection.name,
    collectionRevision,
    modelVersion: model.version,
    finding: { ...finding, folio: folioId, version: s.version },
    museumLabel: folioId
      ? buildMuseumLabel(folioId, s.version, finding, s.readings)
      : undefined,
  };
}
