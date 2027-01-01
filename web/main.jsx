import React, {
  useState,
  useEffect,
  useMemo,
  createContext,
  useContext,
  useCallback,
} from "react";
import { createRoot } from "react-dom/client";
import {
  HashRouter,
  Routes,
  Route,
  NavLink,
  useNavigate,
  useLocation,
  useParams,
} from "react-router-dom";
import { Provider, useSelector, useDispatch } from "react-redux";
import { configureStore, createSlice } from "@reduxjs/toolkit";
import "bootstrap/dist/css/bootstrap.min.css";
import "./style.css";

async function api(path, body, onUnauthorized) {
  let r;
  try {
    r = await fetch("/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        ...(sessionStorage.token
          ? { Authorization: "Bearer " + sessionStorage.token }
          : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    const err = new Error("Disconnected: unable to reach the archive server");
    err.status = 0;
    throw err;
  }
  let data = null;
  try {
    data = await r.json();
  } catch {
    data = { message: r.statusText };
  }
  if (r.status === 401 && onUnauthorized) onUnauthorized();
  if (!r.ok) {
    const msg = Array.isArray(data?.message)
      ? data.message.join("; ")
      : data?.message || r.statusText;
    const err = new Error(msg);
    err.status = r.status;
    throw err;
  }
  return {
    data,
    meta: {
      node: r.headers.get("X-Node") || "",
      cache: r.headers.get("X-Cache") || "",
      requestId: r.headers.get("X-Request-Id") || "",
    },
  };
}

const uiSlice = createSlice({
  name: "ui",
  initialState: {
    pinned: [],
    selectedFrag: null,
    allowanceOverride: "",
  },
  reducers: {
    pin: (state, { payload }) => {
      state.pinned = payload ? [payload] : [];
    },
    selectFrag: (state, { payload }) => {
      state.selectedFrag = state.selectedFrag === payload ? null : payload;
    },
    setAllowance: (state, { payload }) => {
      state.allowanceOverride = payload;
    },
    resetPrivate: (state) => {
      state.pinned = [];
      state.selectedFrag = null;
      state.allowanceOverride = "";
    },
  },
});

const store = configureStore({ reducer: uiSlice.reducer });
const FolioCtx = createContext(null);
const pct = (n) => (100 * n).toFixed(1) + "%";
const fact = (r) =>
  r.kind === "upper"
    ? `${r.a} in Dawn`
    : r.kind === "turned"
      ? `${r.a} turned`
      : `${r.a} ${r.kind === "same" ? "with" : "precedes (same row)"} ${r.b}`;

function useFolio(id, fixedVersion, onUnauthorized) {
  const [folio, setFolio] = useState(null);
  const [meta, setMeta] = useState({ node: "", cache: "", requestId: "" });
  const [error, setError] = useState("");
  const [connState, setConnState] = useState("loading");

  const refresh = useCallback(async () => {
    const query =
      fixedVersion !== undefined && fixedVersion !== null
        ? `?at=${fixedVersion}`
        : "";
    try {
      const res = await api(
        `api/folio/${id}${query}`,
        undefined,
        onUnauthorized,
      );
      setFolio(res.data);
      setMeta(res.meta);
      setError("");
      setConnState("connected");
    } catch (e) {
      setError(e.message);
      setConnState(
        e.status === 0
          ? "disconnected"
          : e.status === 401
            ? "expired"
            : "error",
      );
    }
  }, [id, fixedVersion, onUnauthorized]);

  useEffect(() => {
    setFolio(null);
    refresh();
    // Stay frozen on historical version; poll only live view (within 10s requirement)
    if (fixedVersion !== undefined && fixedVersion !== null) return undefined;
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, [refresh, fixedVersion]);

  return { folio, meta, error, connState, refresh, setFolio, setConnState };
}

function Login({ enter }) {
  const [name, setName] = useState("curator");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(e) {
    e.preventDefault();
    setError("");
    try {
      const res = await api("login", { name, password });
      sessionStorage.token = res.data.token;
      sessionStorage.role = res.data.role;
      enter(res.data.role);
    } catch (x) {
      setError(x.message);
    }
  }

  return (
    <main className="container auth">
      <small>Royal Archive / The Two Depositions</small>
      <h1>Palimpsest</h1>
      <p>One word survives. Which account did it belong to?</p>
      <form onSubmit={onSubmit}>
        <label>
          Console Role
          <select value={name} onChange={(e) => setName(e.target.value)}>
            {["curator", "examiner", "historian"].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label>
          Password
          <input
            required
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        <button type="submit">Sign in</button>
        {error && <p role="alert">{error}</p>}
      </form>
    </main>
  );
}

function Finding({ f }) {
  const cls =
    f.verdict === "Conflict"
      ? "pill-conflict"
      : f.verdict === "Disputed"
        ? "pill-warn"
        : "pill-ok";
  return (
    <section className="metrics" aria-label="Archive finding summary">
      <div>
        <small>Archive finding</small>
        <strong>
          <span className={`pill ${cls}`}>{f.verdict}</span>
        </strong>
      </div>
      <div>
        <small>Physical / transcriptions</small>
        <strong>
          {f.total} / {f.transcriptions ?? "—"}
        </strong>
      </div>
      <div>
        <small>Denied / affirmed (pairs)</small>
        <strong>
          {f.negative} / {f.positive} ({f.pairs})
        </strong>
      </div>
      <div>
        <small>Weight for denial</small>
        <strong>{f.confidence == null ? "—" : pct(f.confidence)}</strong>
      </div>
    </section>
  );
}

function Witness({ code, compareCode, label }) {
  const { path, c, run, onUnauthorized, fixedVersion, s } =
    useContext(FolioCtx);
  const dispatch = useDispatch();
  const selectedFrag = useSelector((st) => st.selectedFrag);
  const allowanceOverride = useSelector((st) => st.allowanceOverride);
  const [item, setItem] = useState(null);

  useEffect(() => {
    if (!code) {
      setItem(null);
      return;
    }
    run(async () => {
      const payload = { key: code, at: s.version };
      if (fixedVersion !== undefined) payload.at = fixedVersion;
      if (allowanceOverride !== "")
        payload.allowance = Number(allowanceOverride);
      const res = await api(path + "/check", payload, onUnauthorized);
      setItem(res.data);
    });
  }, [code, path, fixedVersion, allowanceOverride, s.version]);

  if (!item || !item.admitted) return null;

  const fragById = Object.fromEntries(c.fragments.map((f) => [f.id, f]));
  const otherRows = compareCode
    ? compareCode.split("/").map((r) => r.split("."))
    : null;

  return (
    <div className="paper" aria-label={label || "Reconstruction witness"}>
      <div className="d-flex justify-content-between flex-wrap gap-2">
        <small>
          {label || "Arrangement"} ·{" "}
          {item.denied ? "DENIAL (Q with N)" : "AFFIRMATION (Q apart from N)"}
        </small>
        <small>
          Score {item.score.toFixed(4)} · Disputed boxes:{" "}
          {item.rejected.length ? item.rejected.join(", ") : "none"}
        </small>
      </div>
      {item.lines.map((text, rIdx) => (
        <div key={rIdx} className="mt-2">
          <small>{rIdx ? "Dusk row" : "Dawn row"}</small>
          <div className="strip-row" style={{ "--slots": c.length }}>
            {item.names[rIdx].map((tok, cIdx) => {
              const id = tok.slice(0, -1);
              const turned = tok.endsWith("-");
              const f = fragById[id];
              const isDiff = otherRows && otherRows[rIdx]?.[cIdx] !== tok;
              return (
                <button
                  key={`${rIdx}-${cIdx}`}
                  type="button"
                  className={`strip-card ${isDiff ? "diff" : ""} ${selectedFrag === id ? "selected" : ""}`}
                  onClick={() => dispatch(uiSlice.actions.selectFrag(id))}
                  aria-label={`${rIdx ? "Dusk" : "Dawn"} column ${cIdx} fragment ${id} ${turned ? "reversed" : "upright"} words ${f?.words}${isDiff ? " differs from comparison" : ""}`}
                >
                  <small>
                    c{cIdx} · {tok} {isDiff ? "[CHANGED]" : ""}
                  </small>
                  <strong>{f?.words}</strong>
                  <small>
                    marks {turned ? [...f.marks].reverse().join("") : f.marks}
                    {turned ? " ↻" : ""}
                  </small>
                </button>
              );
            })}
          </div>
          <p className="mb-1">
            <strong>Text equivalent:</strong> {text}
          </p>
        </div>
      ))}
      <details>
        <summary>
          Seam record & disputed boxes ({item.rejected.length} distinct)
        </summary>
        {item.rejectedCards?.length ? (
          <div className="mb-2">
            {item.rejectedCards.map((g) => (
              <p key={g.box} className="mb-1">
                <b>Box {g.box}:</b>{" "}
                {g.cards.map((card, i) => (
                  <span key={i}>
                    {i > 0 ? "; " : ""}
                    {fact(card)} (recorded {card.yes ? "yes" : "no"})
                  </span>
                ))}
              </p>
            ))}
          </div>
        ) : (
          <p>All legacy boxes agree completely.</p>
        )}
        <table>
          <thead>
            <tr>
              <th>Row / Seam</th>
              <th>Ink</th>
              <th>Fibres</th>
              <th>Gap</th>
              <th>P(join)</th>
            </tr>
          </thead>
          <tbody>
            {item.seams.map((e, i) => (
              <tr key={i}>
                <td>
                  {e.row}: {e.from} → {e.to}
                </td>
                <td>{e.ink}</td>
                <td>{e.fibres}</td>
                <td>{e.gap}</td>
                <td>{pct(e.p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function StagingBoard({ c, path, onUnauthorized, onValidated }) {
  const { s } = useContext(FolioCtx);
  const allowance = useSelector((st) => st.allowanceOverride);
  const size = c.length;
  const initBoard = useMemo(() => {
    const rest = c.fragments.filter((f) => f.id !== "A" && f.id !== "B");
    const dawn = [
      { id: "A", reverse: false },
      ...rest
        .filter((_, i) => i % 2 === 0)
        .map((f) => ({ id: f.id, reverse: false })),
    ];
    const dusk = [
      { id: "B", reverse: false },
      ...rest
        .filter((_, i) => i % 2 === 1)
        .map((f) => ({ id: f.id, reverse: false })),
    ];
    return [dawn.slice(0, size), dusk.slice(0, size)];
  }, [c, size]);

  const [rows, setRows] = useState(initBoard);
  const [swapPick, setSwapPick] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const fragById = useMemo(
    () => Object.fromEntries(c.fragments.map((f) => [f.id, f])),
    [c],
  );

  const keyStr = rows
    .map((r) => r.map((t) => t.id + (t.reverse ? "-" : "+")).join("."))
    .join("/");

  const handleSwap = (r, col) => {
    if (col === 0) return;
    if (!swapPick) {
      setSwapPick({ r, col });
      return;
    }
    const next = rows.map((row) => row.map((cell) => ({ ...cell })));
    const a = next[swapPick.r][swapPick.col];
    next[swapPick.r][swapPick.col] = next[r][col];
    next[r][col] = a;
    setFeedback(null);
    setRows(next);
    setSwapPick(null);
  };

  const handleTurn = (r, col) => {
    const f = fragById[rows[r][col].id];
    if (!f?.turn) return;
    const next = rows.map((row) => row.map((cell) => ({ ...cell })));
    next[r][col].reverse = !next[r][col].reverse;
    setFeedback(null);
    setRows(next);
  };

  async function checkBoard() {
    try {
      const res = await api(
        path + "/check",
        {
          key: keyStr,
          at: s.version,
          allowance: allowance === "" ? undefined : Number(allowance),
        },
        onUnauthorized,
      );
      setFeedback(res.data);
      if (res.data.admitted && onValidated) onValidated(keyStr);
    } catch (e) {
      setFeedback({ admitted: false, errors: [e.message] });
    }
  }

  return (
    <div className="board-box">
      <h3>Interactive staging board</h3>
      <p className="mb-2">
        Select any two unlocked strips to exchange them, or flip a turnable
        strip (↻). Fixed anchors A and B remain at column 0.
      </p>
      {rows.map((row, rIdx) => (
        <div key={rIdx}>
          <small>{rIdx ? "Dusk" : "Dawn"}</small>
          <div className="strip-row" style={{ "--slots": c.length }}>
            {row.map((cell, cIdx) => {
              const f = fragById[cell.id];
              const isPicked =
                swapPick && swapPick.r === rIdx && swapPick.col === cIdx;
              const marks = cell.reverse
                ? `${f.marks[1]}${f.marks[0]}`
                : f.marks;
              return (
                <div
                  key={`${rIdx}-${cIdx}`}
                  className={`strip-card ${isPicked ? "selected" : ""}`}
                >
                  <small>
                    c{cIdx} · {cell.id}
                    {cell.reverse ? "-" : "+"} ({marks})
                  </small>
                  <strong>{f.words}</strong>
                  <div className="strip-actions">
                    {cIdx > 0 && (
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => handleSwap(rIdx, cIdx)}
                      >
                        {isPicked ? "Cancel" : swapPick ? "Swap here" : "Move"}
                      </button>
                    )}
                    {f.turn && (
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => handleTurn(rIdx, cIdx)}
                      >
                        Flip ↻
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <div className="d-flex flex-wrap gap-2 align-items-center">
        <button type="button" onClick={checkBoard}>
          Check staged arrangement
        </button>
        <code className="small">{keyStr}</code>
      </div>
      {feedback && (
        <div className="mt-2">
          {feedback.admitted ? (
            <span className="pill pill-ok">Admitted arrangement</span>
          ) : (
            <div role="alert">
              <strong>Not admitted:</strong>
              <ul className="mb-0">
                {(feedback.errors || ["Invalid arrangement"]).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Table() {
  const { c, s, run, path, onUnauthorized, fixedVersion } =
    useContext(FolioCtx);
  const pinned = useSelector((st) => st.pinned);
  const selectedFrag = useSelector((st) => st.selectedFrag);
  const allowanceOverride = useSelector((st) => st.allowanceOverride);
  const dispatch = useDispatch();
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState(null);
  const [overrideFinding, setOverrideFinding] = useState(null);

  useEffect(() => {
    if (allowanceOverride === "") {
      setOverrideFinding(null);
      return;
    }
    run(async () => {
      const q = new URLSearchParams({ allowance: allowanceOverride });
      q.set("at", String(s.version));
      const res = await api(
        `${path}/analysis?${q.toString()}`,
        undefined,
        onUnauthorized,
      );
      setOverrideFinding(res.data);
    });
  }, [allowanceOverride, path, fixedVersion, s.version]);

  const f = overrideFinding || s.finding;
  const choices = useMemo(
    () =>
      Array.from(
        new Set(
          [...(f.candidates || []).map((t) => t.key), f.contrast].filter(
            Boolean,
          ),
        ),
      ),
    [f],
  );
  const activeFrag = selectedFrag
    ? c.fragments.find((x) => x.id === selectedFrag)
    : null;
  const fragCards = activeFrag
    ? c.cards.filter(
        (card) => card.a === activeFrag.id || card.b === activeFrag.id,
      )
    : [];
  const fragTests = activeFrag
    ? c.tests.filter(
        (test) => test.a === activeFrag.id || test.b === activeFrag.id,
      )
    : [];

  return (
    <>
      <Finding f={f} />
      <div className="row g-3 align-items-end mb-2">
        <div className="col-md-6">
          <label>
            Temporary allowance research question (default {c.allowance}; does
            not alter folio)
            <select
              value={allowanceOverride}
              onChange={(e) =>
                dispatch(uiSlice.actions.setAllowance(e.target.value))
              }
            >
              <option value="">Opened folio allowance ({c.allowance})</option>
              {[0, 1, 2, 3].map((n) => (
                <option key={n} value={String(n)}>
                  What if allowance = {n} disputed boxes?
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="col-md-6 small">
          Model: <code>{f.modelVersion}</code> · Collection:{" "}
          <code>{f.collectionRevision}</code>
        </div>
      </div>
      <div className="row g-4">
        <section className="col-lg-7">
          <h2>Reading table</h2>
          {choices.length > 0 ? (
            <>
              <label>
                Top surviving reconstructions (ranked by log-seam score)
                <select
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                >
                  <option value="">Top ranked ({choices[0]})</option>
                  {f.candidates.map((cand) => (
                    <option key={cand.key} value={cand.key}>
                      {cand.denied ? "[DENY]" : "[AFFIRM]"}{" "}
                      {cand.weight != null ? pct(cand.weight) : ""} · {cand.key}
                    </option>
                  ))}
                  {f.contrast &&
                    !f.candidates.some((cand) => cand.key === f.contrast) && (
                      <option value={f.contrast}>
                        [OPPOSING] {f.contrast}
                      </option>
                    )}
                </select>
              </label>
              <Witness
                code={draft || choices[0]}
                compareCode={pinned[0]}
                label="Selected reading"
              />
              <div className="d-flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    dispatch(uiSlice.actions.pin(draft || choices[0]))
                  }
                >
                  Pin for comparison
                </button>
                {f.contrast && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      const k = draft || choices[0];
                      dispatch(uiSlice.actions.pin(k));
                      setDraft(
                        f.candidates.find((x) => x.key === k)?.denied ||
                          k === f.strongestDenial?.key
                          ? f.strongestAffirmation.key
                          : f.strongestDenial.key,
                      );
                    }}
                  >
                    Jump to opposing reading
                  </button>
                )}
                {pinned[0] && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => dispatch(uiSlice.actions.pin(null))}
                  >
                    Clear pin
                  </button>
                )}
              </div>
              {pinned[0] && (
                <>
                  <h3>Pinned comparison</h3>
                  <Witness
                    code={pinned[0]}
                    compareCode={draft || choices[0]}
                    label="Pinned reading"
                  />
                </>
              )}
            </>
          ) : (
            <div role="alert">
              No surviving arrangement admits the current evidence (Conflict).
            </div>
          )}

          {f.seamDiffs?.length > 0 && (
            <details className="mt-3">
              <summary>
                Strongest denial vs strongest affirmation (seam score
                differences)
              </summary>
              <p className="small mb-1">
                Changed positions:{" "}
                {f.changedPositions
                  .map((d) => `${d.row} c${d.col}: ${d.a} vs ${d.b}`)
                  .join("; ")}
              </p>
              <table>
                <thead>
                  <tr>
                    <th>Position</th>
                    <th>Denial seam</th>
                    <th>Affirmation seam</th>
                    <th>Δ ln(p)</th>
                  </tr>
                </thead>
                <tbody>
                  {f.seamDiffs.slice(0, 6).map((d, i) => (
                    <tr key={i}>
                      <td>{d.position}</td>
                      <td>
                        {d.denialSeam} ({pct(d.denialP)})
                      </td>
                      <td>
                        {d.affirmationSeam} ({pct(d.affirmationP)})
                      </td>
                      <td>{d.logDiff.toFixed(4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}

          <StagingBoard
            c={c}
            path={path}
            onUnauthorized={onUnauthorized}
            onValidated={(k) => setDraft(k)}
          />

          <form
            className="mt-3"
            onSubmit={(e) => {
              e.preventDefault();
              const orderKey = e.target.order.value;
              run(async () => {
                const res = await api(
                  path + "/check",
                  {
                    key: orderKey,
                    at: s.version,
                    allowance:
                      allowanceOverride === ""
                        ? undefined
                        : Number(allowanceOverride),
                  },
                  onUnauthorized,
                );
                setNotice(res.data);
                if (res.data?.admitted) setDraft(res.data.key);
              });
            }}
          >
            <label>
              Check arrangement key directly
              <input
                name="order"
                placeholder="A+.Q+.D+.I+.O+.G+/B+.W+.E+.N+.P+.H+"
                required
              />
            </label>
            <button type="submit">Check order</button>
          </form>
          {notice && (
            <div className="mt-2">
              {notice.admitted ? (
                <span className="pill pill-ok">Admitted: {notice.key}</span>
              ) : (
                <div role="alert">
                  {(notice.errors || ["Rejected"]).join(" · ")}
                </div>
              )}
            </div>
          )}
        </section>

        <aside className="col-lg-5">
          <h2>Fragment tray</h2>
          <p className="small">
            Select any fragment to inspect marks, permitted columns, and
            constraining evidence.
          </p>
          <div className="tray">
            {c.fragments.map((t) => (
              <button
                type="button"
                key={t.id}
                className={`tray-item ${selectedFrag === t.id ? "selected" : ""}`}
                onClick={() => dispatch(uiSlice.actions.selectFrag(t.id))}
              >
                <small>
                  {t.id} · marks {t.marks} {t.turn ? "↻" : ""} · cols{" "}
                  {t.slots.join(",")}
                </small>
                <span>{t.words}</span>
              </button>
            ))}
          </div>
          {activeFrag && (
            <div className="paper">
              <h3>
                Fragment {activeFrag.id}: “{activeFrag.words}”
              </h3>
              <p className="mb-1">
                Edge marks: <code>{activeFrag.marks}</code> · Reversible:{" "}
                {activeFrag.turn ? "yes" : "no"} · Permitted columns:{" "}
                {activeFrag.slots.join(", ")}
              </p>
              <p className="mb-1">
                Ink {activeFrag.ink} · Fibres {activeFrag.fibres} · Level{" "}
                {activeFrag.level}
              </p>
              <p className="mb-1">
                <strong>Cards:</strong>{" "}
                {fragCards.length
                  ? fragCards
                      .map(
                        (r) => `${r.box}: ${fact(r)} (${r.yes ? "yes" : "no"})`,
                      )
                      .join("; ")
                  : "none"}
              </p>
              <p className="mb-0">
                <strong>Tests:</strong>{" "}
                {fragTests.length
                  ? fragTests.map((t) => `${t.id}: ${fact(t)}`).join("; ")
                  : "none"}
              </p>
            </div>
          )}
          <h3>Legacy archive cards</h3>
          {c.cards.map((r, i) => (
            <p key={i} className="mb-1">
              <b>{r.box}</b> · {fact(r)} / recorded{" "}
              <strong>{r.yes ? "yes" : "no"}</strong>
            </p>
          ))}
        </aside>
      </div>
    </>
  );
}

function Lab() {
  const { s, c, path, role, send, run, onUnauthorized } = useContext(FolioCtx);
  const [guide, setGuide] = useState(null);
  const [reviseTest, setReviseTest] = useState("");
  const [reviseAnswer, setReviseAnswer] = useState("yes");
  const [reviseReason, setReviseReason] = useState("");

  useEffect(() => {
    if (s.phase === "Study") {
      run(async () => {
        const res = await api(
          path + "/plan?at=" + s.version,
          undefined,
          onUnauthorized,
        );
        setGuide(res.data);
      });
    } else {
      setGuide(null);
    }
  }, [s.version, s.phase, path]);

  const revisable = s.readings.filter((r) => r.answer !== "blank");
  useEffect(() => {
    if (revisable.length && !revisable.some((r) => r.test === reviseTest)) {
      const first = revisable[0];
      setReviseTest(first.test);
      setReviseAnswer(first.answer === "yes" ? "no" : "yes");
    }
  }, [s.readings]);

  return (
    <>
      <Finding f={s.finding} />
      <div className="status-bar">
        <span className="pill">Budget: {s.budget} credits</span>
        <span className="pill">
          Blank allowance:{" "}
          {s.blankUsed ? "used (0 left)" : "available (1 left)"}
        </span>
        <span className="pill">
          Consumed patches:{" "}
          {s.consumedPatches?.length ? s.consumedPatches.join(", ") : "none"}
        </span>
        {s.finding.verdict === "Conflict" && (
          <span className="pill pill-conflict">
            Authorisations suspended at Conflict
          </span>
        )}
      </div>
      <div className="row g-4">
        <section className="col-lg-7">
          <h2>Conservation desk</h2>
          <div className="d-flex flex-wrap gap-2 mb-2">
            {role === "curator" && s.phase === "Sealed" && (
              <button type="button" onClick={() => send({ action: "open" })}>
                Open collection
              </button>
            )}
            {role === "curator" && s.phase === "Study" && (
              <button type="button" onClick={() => send({ action: "submit" })}>
                Submit for review
              </button>
            )}
            {role === "historian" && s.phase === "Review" && (
              <button type="button" onClick={() => send({ action: "publish" })}>
                Publish finding
              </button>
            )}
          </div>
          {s.pending && (
            <div className="paper">
              <h3>Pending inspection · {s.pending}</h3>
              <p className="mb-2">Awaiting examiner recording.</p>
              {role === "examiner" &&
                ["yes", "no", "blank"]
                  .filter((a) => !(a === "blank" && s.blankUsed))
                  .map((answer) => (
                    <button
                      type="button"
                      key={answer}
                      onClick={() =>
                        send({ action: "record", test: s.pending, answer })
                      }
                    >
                      Record {answer}
                    </button>
                  ))}
            </div>
          )}
          <table>
            <thead>
              <tr>
                <th>Test</th>
                <th>Question</th>
                <th>Patches</th>
                <th>Cost</th>
                <th>Result / Action</th>
              </tr>
            </thead>
            <tbody>
              {c.tests.map((t) => {
                const reading = s.readings.find((r) => r.test === t.id);
                const avail = s.available.includes(t.id);
                const patchBlocked = t.patches.some((p) =>
                  (s.consumedPatches || []).includes(p),
                );
                return (
                  <tr key={t.id}>
                    <td>
                      <strong>{t.id}</strong>
                    </td>
                    <td>{fact(t)}</td>
                    <td>{t.patches.join(", ")}</td>
                    <td>{t.cost}</td>
                    <td>
                      {reading ? (
                        <span>
                          {reading.answer} (rev {reading.revision})
                        </span>
                      ) : patchBlocked ? (
                        <small>Patch consumed</small>
                      ) : (
                        "—"
                      )}
                      {s.phase === "Study" && role === "curator" && avail && (
                        <button
                          type="button"
                          onClick={() =>
                            send({ action: "authorise", test: t.id })
                          }
                        >
                          Authorise {t.id}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {role === "examiner" &&
            s.phase === "Study" &&
            revisable.length > 0 && (
              <form
                className="paper mt-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  send({
                    action: "revise",
                    test: reviseTest,
                    answer: reviseAnswer,
                    reason: reviseReason,
                  });
                  setReviseReason("");
                }}
              >
                <h3>Transcript revision (Appeal)</h3>
                <p className="small">
                  Only nonblank readings may be revised to the opposite answer
                  with a nonempty reason. No extra credits or patches are
                  consumed.
                </p>
                <label>
                  Reading
                  <select
                    value={reviseTest}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setReviseTest(nextId);
                      const cur = revisable.find((r) => r.test === nextId);
                      if (cur)
                        setReviseAnswer(cur.answer === "yes" ? "no" : "yes");
                    }}
                  >
                    {revisable.map((r) => (
                      <option key={r.test} value={r.test}>
                        {r.test} (current: {r.answer})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Corrected answer
                  <select
                    value={reviseAnswer}
                    onChange={(e) => setReviseAnswer(e.target.value)}
                  >
                    <option value="yes">yes</option>
                    <option value="no">no</option>
                  </select>
                </label>
                <label>
                  Reason for correction
                  <input
                    value={reviseReason}
                    onChange={(e) => setReviseReason(e.target.value)}
                    required
                    placeholder="Second reading of the archived image."
                  />
                </label>
                <button type="submit">Submit revision</button>
              </form>
            )}
        </section>

        <aside className="col-lg-5">
          <h2>Inspection policy</h2>
          {guide?.suspended ? (
            <div role="alert">{guide.reason}</div>
          ) : guide ? (
            <>
              <p className="mb-1">
                Recommended:{" "}
                <strong className="pill pill-ok">{guide.recommended}</strong> ·{" "}
                {guide.states} states · {guide.runtimeMs} ms
              </p>
              {guide.cheapestBaseline && (
                <p className="small mb-2">
                  Cheapest-first baseline: <b>{guide.cheapestBaseline.id}</b>{" "}
                  (worst {guide.cheapestBaseline.worst}, exp{" "}
                  {guide.cheapestBaseline.expected.toFixed(3)}, expCost{" "}
                  {guide.cheapestBaseline.expectedCost.toFixed(3)})
                </p>
              )}
              {guide.choices.map((t) => (
                <details key={t.id} open={t.id === guide.recommended}>
                  <summary>
                    <strong>{t.id}</strong> (cost {t.cost}) · worst{" "}
                    <b>{t.worst}</b> · exp {t.expected.toFixed(3)} · expCost{" "}
                    {t.expectedCost.toFixed(3)}
                  </summary>
                  {t.branches.map((b) => (
                    <div key={b.answer} className="ms-2 mb-2">
                      <p className="mb-0">
                        <b>{b.answer}</b> · {s.budget - t.cost} credits left ·{" "}
                        {b.answer === "blank"
                          ? "no further blanks"
                          : "blank " +
                            (guide.blankAllowed ? "available" : "used")}{" "}
                        (p={pct(b.probability)}, n={b.size}) → next{" "}
                        <code>{b.nextDecision}</code> (worst {b.worst}, exp{" "}
                        {b.expected.toFixed(3)}, expCost{" "}
                        {b.expectedCost.toFixed(3)})
                      </p>
                      {b.nextChoices?.length > 0 && (
                        <details className="ms-2">
                          <summary className="small">Expand next level</summary>
                          {b.nextChoices.map((nc) => (
                            <details key={nc.id} className="small mb-0">
                              <summary>
                                {nc.id}: worst {nc.worst}, exp{" "}
                                {nc.expected.toFixed(3)}, expCost{" "}
                                {nc.expectedCost.toFixed(3)}
                              </summary>
                              {nc.branches.map((nb) => (
                                <div key={nb.answer}>
                                  {nb.answer} ({pct(nb.probability)}, {nb.size}{" "}
                                  arrangements) → {nb.nextDecision}, worst{" "}
                                  {nb.worst}, expected {nb.expected.toFixed(3)},
                                  cost {nb.expectedCost.toFixed(3)}
                                </div>
                              ))}
                            </details>
                          ))}
                        </details>
                      )}
                    </div>
                  ))}
                </details>
              ))}
            </>
          ) : (
            <p className="small">Policy planning is active during Study.</p>
          )}
        </aside>
      </div>
    </>
  );
}

function Archive() {
  const { s, id, path, run, onUnauthorized, fixedVersion } =
    useContext(FolioCtx);
  const navigate = useNavigate();
  const past = fixedVersion === undefined ? null : s;
  const setPast = (x) =>
    navigate("/folio/" + id + (x ? "/v/" + x.version : "") + "/ledger");
  const [events, setEvents] = useState([]);
  const [preview, setPreview] = useState(null);
  const [subsetInput, setSubsetInput] = useState("");
  const [subsetRes, setSubsetRes] = useState(null);
  const [pkgUrl, setPkgUrl] = useState("");

  useEffect(() => {
    run(async () => {
      const res = await api(path + "/events", undefined, onUnauthorized);
      setEvents(res.data);
    });
  }, [s.version, path]);

  const v = past || s;
  const ex = v.finding?.explanation;

  async function downloadPackage() {
    run(async () => {
      const res = await api(
        path + "/export?at=" + v.version,
        undefined,
        onUnauthorized,
      );
      const blob = new Blob([JSON.stringify(res.data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      setPkgUrl(url);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${id}-evidence-package.json`;
      a.click();
    });
  }

  return (
    <>
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
        <h2>
          Ledger ·{" "}
          {past
            ? `Historical snapshot v${v.version} (frozen)`
            : `Live v${v.version}`}
        </h2>
        <div className="d-flex flex-wrap gap-2">
          {past && (
            <button
              type="button"
              onClick={() => {
                setPreview(null);
                navigate(`/folio/${id}/ledger`);
              }}
            >
              Return to live
            </button>
          )}
          <button type="button" className="secondary" onClick={downloadPackage}>
            Export evidence package
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => window.print()}
          >
            Print finding
          </button>
        </div>
      </div>

      {v.museumLabel && (
        <blockquote className="label-quote">
          <small className="d-block mb-1">Museum label (≤ 90 words)</small>
          {v.museumLabel}
        </blockquote>
      )}

      <Finding f={v.finding} />
      <p>
        {id} · v{v.version} · {v.collectionRevision} · {v.modelVersion}
      </p>
      {[v.finding.strongestDenial, v.finding.strongestAffirmation]
        .filter(Boolean)
        .map((w) => (
          <p key={w.key}>
            <code>{w.key}</code>
            <br />
            {w.lines.join(" / ")}
          </p>
        ))}

      {ex && (
        <div className="paper">
          <h3>Minimum defensible explanation</h3>
          {ex.kind === "decisive" && (
            <p className="mb-1">
              Minimal proof set:{" "}
              <strong>
                {ex.minProof?.length
                  ? ex.minProof.join(", ")
                  : "∅ (opening rules alone)"}
              </strong>
            </p>
          )}
          {ex.kind === "conflict" && (
            <>
              <p className="mb-1">
                Minimal conflict core:{" "}
                <strong>
                  {ex.minConflictCore?.length
                    ? ex.minConflictCore.join(", ")
                    : "∅ (opening rules inconsistent)"}
                </strong>
              </p>
              <p className="mb-1">
                Minimal withdrawal to restore consistency:{" "}
                <strong>
                  {ex.minWithdrawal === null
                    ? "Impossible (opening rules alone conflict)"
                    : ex.minWithdrawal.join(", ")}
                </strong>
              </p>
            </>
          )}
          <p className="small mb-0">{ex.note}</p>
          <form
            className="mt-2 d-flex flex-wrap gap-2 align-items-center"
            onSubmit={(e) => {
              e.preventDefault();
              const tests = subsetInput
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean);
              run(async () => {
                const res = await api(
                  path + "/explain",
                  { tests, at: v.version },
                  onUnauthorized,
                );
                setSubsetRes(res.data);
              });
            }}
          >
            <input
              aria-label="Test subset to check"
              placeholder="e.g. L1,L3"
              value={subsetInput}
              onChange={(e) => setSubsetInput(e.target.value)}
            />
            <button type="submit" className="secondary">
              Verify subset
            </button>
            {subsetRes && (
              <span className="small">
                [{subsetRes.tests.join(", ") || "∅"}] →{" "}
                <b>{subsetRes.verdict}</b> ({subsetRes.total} survivors, matches
                full: {subsetRes.matchesFullVerdict ? "yes" : "no"})
              </span>
            )}
          </form>
        </div>
      )}

      <div className="row g-4">
        <section className="col-md-6">
          <h3>Decision journal</h3>
          <p>
            <button
              type="button"
              className="secondary"
              onClick={() =>
                run(async () => {
                  const res = await api(
                    path + "?at=0",
                    undefined,
                    onUnauthorized,
                  );
                  setPast(res.data);
                  setPreview(null);
                })
              }
            >
              v0
            </button>{" "}
            Opening sealed state
          </p>
          {events.map((e) => (
            <div key={e.seq} className="mb-1">
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  run(async () => {
                    const res = await api(
                      `${path}?at=${e.version}`,
                      undefined,
                      onUnauthorized,
                    );
                    setPast(res.data);
                    setPreview(null);
                  })
                }
              >
                v{e.version}
              </button>{" "}
              <b>{e.actor}</b> / {e.command.action} {e.command.test || ""}{" "}
              {e.command.answer || ""}{" "}
              {e.command.reason ? `— "${e.command.reason}"` : ""}
              {["record", "revise"].includes(e.command.action) &&
                events
                  .filter(
                    (r) =>
                      r.version > e.version &&
                      r.command.action === "revise" &&
                      r.command.test === e.command.test,
                  )
                  .slice(0, 1)
                  .map((r) => (
                    <div key={r.version} className="ms-3">
                      <a href={"#/folio/" + id + "/v/" + r.version + "/ledger"}>
                        Superseded at v{r.version}
                      </a>{" "}
                      by {r.actor} · {r.command.reason}
                    </div>
                  ))}
              <small className="d-block ms-5">
                {e.at} · {e.requestId}{" "}
                {e.version > v.version ? "(later decision)" : ""}
              </small>
            </div>
          ))}
        </section>

        <section className="col-md-6">
          <h3>Readings at v{v.version}</h3>
          {v.readings.length === 0 && (
            <p className="small">No modern readings recorded yet.</p>
          )}
          {v.readings.map((r) => (
            <div key={r.test} className="mb-2">
              <b>{r.test}</b> · {r.answer} · rev {r.revision}
              {r.reason && (
                <span className="small d-block">Reason: {r.reason}</span>
              )}
              {r.answer !== "blank" && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    run(async () => {
                      const res = await api(
                        `${path}/analysis?at=${v.version}&omit=${r.test}`,
                        undefined,
                        onUnauthorized,
                      );
                      setPreview({ test: r.test, data: res.data });
                    })
                  }
                >
                  Preview without {r.test}
                </button>
              )}
            </div>
          ))}
          {preview && (
            <div className="paper">
              <h3>Read-only comparison without {preview.test}</h3>
              <Finding f={preview.data} />
            </div>
          )}
        </section>
      </div>
      {pkgUrl && <span className="d-none">{pkgUrl}</span>}
    </>
  );
}

function Desk({ role, logout }) {
  const params = useParams();
  const navigate = useNavigate();
  const [id, setId] = useState(
    params.folioId || localStorage.folio || "citadel",
  );
  const fixedVersion =
    params.version !== undefined ? Number(params.version) : undefined;
  const link =
    "/folio/" + id + (fixedVersion === undefined ? "" : "/v/" + fixedVersion);
  const [c, setCollection] = useState(null);
  const [msg, setMsg] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);

  const onUnauthorized = useCallback(() => {
    setSessionExpired(true);
    sessionStorage.removeItem("token");
  }, []);

  useEffect(() => {
    if (params.folioId && params.folioId !== id) setId(params.folioId);
  }, [params.folioId]);

  const {
    folio: s,
    meta,
    error,
    connState,
    refresh,
    setFolio,
  } = useFolio(id, fixedVersion, onUnauthorized);
  const path = "api/folio/" + id;

  const run = async (fn) => {
    try {
      setMsg("");
      await fn();
    } catch (e) {
      setMsg(e.message);
    }
  };

  useEffect(() => {
    run(async () => {
      const res = await api("api/collection", undefined, onUnauthorized);
      setCollection(res.data);
    });
  }, []);

  const [retry, setRetry] = useState(null);
  const [notice, setNotice] = useState("");
  const send = (body) =>
    run(async () => {
      if (fixedVersion !== undefined) return;
      const cmd = body.key
        ? body
        : { ...body, version: s.version, key: crypto.randomUUID() };
      setNotice("Pending confirmation");
      try {
        const res = await api(path, cmd, onUnauthorized);
        setRetry(null);
        setNotice(
          "Accepted " +
            cmd.action +
            " · v" +
            res.data.version +
            " · request " +
            res.meta.requestId,
        );
        setFolio(res.data);
        await refresh();
      } catch (err) {
        const uncertain = err.status === 0 || err.status >= 500;
        setRetry(uncertain ? cmd : null);
        setNotice(uncertain ? "Outcome unknown" : "Rejected");
        throw err;
      }
    });

  return (
    <main className="container py-3">
      <header>
        <b>PALIMPSEST / {role}</b>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const nextId = e.target.folio.value.trim();
            localStorage.folio = nextId;
            setId(nextId);
            store.dispatch(uiSlice.actions.resetPrivate());
            navigate(`/folio/${nextId}`);
          }}
        >
          <input
            name="folio"
            aria-label="Folio identifier"
            defaultValue={id}
            key={id}
            pattern="[a-z0-9\-]{1,40}"
            required
          />
          <button type="submit">Load</button>
        </form>
        <button type="button" className="secondary" onClick={logout}>
          Sign out
        </button>
      </header>
      <nav aria-label="Archive navigation">
        <NavLink to={link} end>
          Reconstructions
        </NavLink>
        <NavLink to={link + "/lab"}>Inspections</NavLink>
        <NavLink to={link + "/ledger"}>Ledger</NavLink>
      </nav>

      <div className="status-bar">
        <span
          className={`pill ${connState === "connected" ? "pill-ok" : "pill-warn"}`}
        >
          {sessionExpired ? "Session expired" : connState}
        </span>
        {meta.node && <span className="pill">Replica: {meta.node}</span>}
        {meta.cache && <span className="pill">Cache: {meta.cache}</span>}
        {s && (
          <span className="small">
            {c?.name} / <b>{id}</b> / {s.phase} / v{s.version} · {s.budget}{" "}
            credits left
          </span>
        )}
      </div>

      {fixedVersion !== undefined && (
        <p className="paper">
          Frozen at v{fixedVersion} · Read only ·{" "}
          <NavLink to={"/folio/" + id}>Return to live reading</NavLink>
        </p>
      )}
      {notice && (
        <div role="status">
          {notice}{" "}
          {retry && (
            <button onClick={() => send(retry)}>Retry same command</button>
          )}
        </div>
      )}
      {sessionExpired && (
        <div role="alert">
          Session expired. Please{" "}
          <button type="button" onClick={logout}>
            sign in again
          </button>{" "}
          to continue.
        </div>
      )}
      {(msg || error) && !sessionExpired && (
        <div role="alert">
          {msg || error}{" "}
          <button type="button" className="secondary" onClick={refresh}>
            Refresh
          </button>
        </div>
      )}

      {s && c && !sessionExpired ? (
        <FolioCtx.Provider
          value={{
            s,
            c,
            path,
            id,
            run,
            send,
            role: fixedVersion === undefined ? role : "reader",
            onUnauthorized,
            fixedVersion,
          }}
        >
          <Routes>
            <Route index element={<Table key={s.version} />} />
            <Route path="lab" element={<Lab />} />
            <Route path="ledger" element={<Archive />} />
            <Route path="*" element={<Table />} />
          </Routes>
        </FolioCtx.Provider>
      ) : (
        <p>Reading the archive…</p>
      )}
    </main>
  );
}

function App() {
  const [role, setRole] = useState(sessionStorage.role || "");
  const location = useLocation();
  const navigate = useNavigate();

  const enter = (newRole) => {
    setRole(newRole);
    const dest = sessionStorage.getItem("redirectAfterLogin");
    if (dest) {
      sessionStorage.removeItem("redirectAfterLogin");
      navigate(dest, { replace: true });
    }
  };

  useEffect(() => {
    if (!role && location.pathname !== "/") {
      sessionStorage.setItem(
        "redirectAfterLogin",
        location.pathname + location.search,
      );
    }
  }, [role, location]);

  const logout = () => {
    sessionStorage.clear();
    localStorage.removeItem("folio");
    store.dispatch(uiSlice.actions.resetPrivate());
    setRole("");
  };

  if (!role) return <Login enter={enter} />;
  const scope = location.pathname.replace(/\/(ledger|lab)$/, "");

  return (
    <Routes>
      <Route
        path="/folio/:folioId/v/:version/*"
        element={<Desk key={scope} role={role} logout={logout} />}
      />
      <Route
        path="/folio/:folioId/*"
        element={<Desk key={scope} role={role} logout={logout} />}
      />
      <Route
        path="/*"
        element={<Desk key={scope} role={role} logout={logout} />}
      />
    </Routes>
  );
}

createRoot(document.getElementById("root")).render(
  <Provider store={store}>
    <HashRouter>
      <App />
    </HashRouter>
  </Provider>,
);
