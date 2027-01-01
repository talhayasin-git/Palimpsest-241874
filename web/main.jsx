import React, {
  useState,
  useEffect,
  useMemo,
  createContext,
  useContext,
} from "react";
import { createRoot } from "react-dom/client";
import { HashRouter, Routes, Route, NavLink } from "react-router-dom";
import { Provider, useSelector, useDispatch } from "react-redux";
import { configureStore, createSlice } from "@reduxjs/toolkit";
import "bootstrap/dist/css/bootstrap.min.css";
import "./style.css";
const api = async (path, body) => {
  const r = await fetch("/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + sessionStorage.token,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.message || r.statusText);
  return data;
};
const selection = createSlice({
  name: "selection",
  initialState: [],
  reducers: {
    toggle: (list, { payload: s }) =>
      list.includes(s) ? list.filter((i) => i !== s) : [...list, s],
    set: (_, a) => a.payload,
  },
});
const store = configureStore({ reducer: selection.reducer });
const Folio = createContext(null);
const pct = (n) => (100 * n).toFixed(1) + "%";
function useFolio(id) {
  const [folio, set] = useState(null),
    [error, fail] = useState("");
  const refresh = () =>
    api("api/folio/" + id)
      .then((s) => {
        set(s);
        fail("");
      })
      .catch((e) => fail(e.message));
  useEffect(() => {
    set(null);
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [id]);
  return { folio, error, refresh, set };
}
function Login({ enter }) {
  const [name, user] = useState("curator"),
    [password, pass] = useState(""),
    [error, msg] = useState("");
  async function login(e) {
    e.preventDefault();
    try {
      const info = await api("login", { name, password });
      sessionStorage.token = info.token;
      sessionStorage.role = info.role;
      enter(info.role);
    } catch (x) {
      msg(x.message);
    }
  }
  return (
    <main className="container auth">
      <small>ROYAL ARCHIVE / THE TWO DEPOSITIONS</small>
      <h1>Palimpsest</h1>
      <p>One word survives. Which account did it belong to?</p>
      <form onSubmit={login}>
        <label>
          Console
          <select value={name} onChange={(e) => user(e.target.value)}>
            {["curator", "examiner", "historian"].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Password
          <input
            required
            type="password"
            value={password}
            onChange={(e) => pass(e.target.value)}
          />
        </label>
        <button>Sign in</button>
        <p role="alert">{error}</p>
      </form>
    </main>
  );
}
const fact = (r) =>
  r.kind === "upper"
    ? r.a + " in Dawn"
    : r.kind === "turned"
      ? r.a + " turned"
      : r.a + (r.kind === "same" ? " with " : " precedes ") + r.b;
function Finding({ f }) {
  return (
    <section className="metrics">
      <div>
        <small>Archive finding</small>
        <strong>{f.verdict}</strong>
      </div>
      <div>
        <small>Reconstructions</small>
        <strong>{f.total}</strong>
      </div>
      <div>
        <small>Denied / affirmed</small>
        <strong>
          {f.negative} / {f.positive}
        </strong>
      </div>
      <div>
        <small>Weight for denial</small>
        <strong>{f.confidence == null ? "—" : pct(f.confidence)}</strong>
      </div>
    </section>
  );
}
function Witness({ code }) {
  const { s, path, run } = useContext(Folio);
  const [item, show] = useState(null);
  useEffect(() => {
    if (!code) {
      show(null);
      return;
    }
    run(async () => show(await api(path + "/check", { key: code })));
  }, [code, s.version]);
  if (!item) return null;
  return (
    <div className="paper">
      {item.lines.map((text, i) => (
        <div key={i}>
          <small>
            {i ? "Dusk" : "Dawn"} · {item.names[i].join("  ")}
          </small>
          <h3>{text}</h3>
        </div>
      ))}
      <details>
        <summary>Seam record / {item.score.toFixed(4)}</summary>
        <p>Disagrees with {item.rejected.join(", ") || "no boxes"}</p>
        <table>
          <thead>
            <tr>
              <th>Seam</th>
              <th>Ink</th>
              <th>Fibres</th>
              <th>Gap</th>
              <th>Fit</th>
            </tr>
          </thead>
          <tbody>
            {item.seams.map((e) => (
              <tr key={e.from}>
                <td>
                  {e.from} → {e.to}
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
function Table() {
  const { c, s, run, path } = useContext(Folio);
  const f = s.finding,
    pinned = useSelector((v) => v),
    dispatch = useDispatch();
  const [draft, edit] = useState(""),
    [notice, report] = useState("");
  const choices = useMemo(
    () =>
      Array.from(
        new Set(
          [...f.candidates.map((t) => t.key), f.contrast].filter(Boolean),
        ),
      ),
    [f],
  );
  return (
    <>
      <Finding f={f} />
      <div className="row g-4">
        <section className="col-lg-7">
          <h2>Reading table</h2>
          {choices.length > 0 && (
            <>
              <label>
                Candidate
                <select value={draft} onChange={(e) => edit(e.target.value)}>
                  <option value="">Choose a reconstruction</option>
                  {choices.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <Witness code={draft || choices[0]} />
              <button
                onClick={() =>
                  dispatch(selection.actions.set([draft || choices[0]]))
                }
              >
                Pin reading
              </button>
              {f.contrast && (
                <button onClick={() => edit(f.contrast)}>
                  Opposing reading
                </button>
              )}
              {pinned[0] && (
                <>
                  <h3>Pinned comparison</h3>
                  <Witness code={pinned[0]} />
                </>
              )}
            </>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                const data = await api(path + "/check", {
                  key: e.target.order.value,
                });
                report(data?.key ? "Admitted" : "Not admitted");
                if (data?.key) edit(data.key);
              });
            }}
          >
            <label>
              Manual order
              <input name="order" placeholder="A+.Q+…/B+.W+…" required />
            </label>
            <button>Check order</button> {notice}
          </form>
        </section>
        <aside className="col-lg-5">
          <h2>Fragment tray</h2>
          <div className="tray">
            {c.fragments.map((t) => (
              <div key={t.id}>
                <small>
                  {t.id} / {t.marks} {t.turn ? "↻" : ""}
                </small>
                <span>{t.words}</span>
              </div>
            ))}
          </div>
          <h3>Archive cards</h3>
          {c.cards.map((r, i) => (
            <p key={i}>
              <b>{r.box}</b> · {fact(r)} / {r.yes ? "yes" : "no"}
            </p>
          ))}
        </aside>
      </div>
    </>
  );
}
function Lab() {
  const { s, c, path, role, send, run } = useContext(Folio);
  const [guide, save] = useState(null);
  useEffect(() => {
    if (s.phase === "Study") run(async () => save(await api(path + "/plan")));
    else save(null);
  }, [s.version]);
  return (
    <>
      <Finding f={s.finding} />
      <div className="row g-4">
        <section className="col-lg-7">
          <h2>Conservation desk</h2>
          {role === "curator" && s.phase === "Sealed" && (
            <button onClick={() => send({ action: "open" })}>
              Open collection
            </button>
          )}
          {role === "curator" && s.phase === "Study" && (
            <button onClick={() => send({ action: "submit" })}>
              Submit for review
            </button>
          )}
          {role === "historian" && s.phase === "Review" && (
            <button onClick={() => send({ action: "publish" })}>
              Publish finding
            </button>
          )}
          {s.pending && (
            <div className="paper">
              <h3>Pending · {s.pending}</h3>
              {role === "examiner" &&
                ["yes", "no", "blank"].map((answer) => (
                  <button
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
                <th>Sites</th>
                <th>Cost</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {c.tests.map((t) => (
                <tr key={t.id}>
                  <td>{t.id}</td>
                  <td>{fact(t)}</td>
                  <td>{t.patches.join(", ")}</td>
                  <td>{t.cost}</td>
                  <td>
                    {s.readings.find((r) => r.test === t.id)?.answer || "—"}
                    {s.phase === "Study" &&
                      role === "curator" &&
                      s.available.includes(t.id) && (
                        <button
                          onClick={() =>
                            send({ action: "authorise", test: t.id })
                          }
                        >
                          Use {t.id}
                        </button>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {role === "examiner" &&
            s.phase === "Study" &&
            s.readings.length > 0 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const d = new FormData(e.target);
                  send({
                    action: "revise",
                    ...Object.fromEntries(d.entries()),
                  });
                }}
              >
                <h3>Transcript revision</h3>
                <select aria-label="Reading" name="test">
                  {s.readings.map((r) => (
                    <option key={r.test}>{r.test}</option>
                  ))}
                </select>
                <select aria-label="Answer" name="answer">
                  <option>yes</option>
                  <option>no</option>
                </select>
                <input
                  aria-label="Reason"
                  name="reason"
                  required
                  placeholder="Reason"
                />
                <button>Revise</button>
              </form>
            )}
        </section>
        <aside className="col-lg-5">
          <h2>Inspection study</h2>
          {guide && <p>{guide.states} states examined</p>}
          {guide?.choices.map((t) => (
            <details key={t.id}>
              <summary>
                {t.id} · worst {t.worst} pairs
              </summary>
              {t.branches.map((b) => (
                <p key={b.answer}>
                  {b.answer} / {b.size} readings / {b.pairs} terminal pairs
                </p>
              ))}
            </details>
          ))}
        </aside>
      </div>
    </>
  );
}
function Archive() {
  const { s, id, path, run } = useContext(Folio);
  const [past, set] = useState(null),
    [events, list] = useState([]),
    [preview, show] = useState(null);
  useEffect(() => {
    run(async () => list(await api(path + "/events")));
  }, [s.version]);
  const v = past || s;
  return (
    <>
      <h2>Ledger · version {v.version}</h2>
      <button
        onClick={() => {
          set(null);
          show(null);
        }}
      >
        Return to live
      </button>
      <a
        download={id + ".json"}
        href={
          "data:application/json;charset=utf-8," +
          encodeURIComponent(JSON.stringify(events, null, 2))
        }
      >
        Export journal
      </a>
      <button onClick={() => window.print()}>Print finding</button>
      <Finding f={v.finding} />
      <div className="row g-4">
        <section className="col-md-6">
          <h3>Commands</h3>
          {events.map((e) => (
            <div key={e.seq}>
              <button
                onClick={() =>
                  run(async () => {
                    set(await api(path + "?at=" + e.version));
                    show(null);
                  })
                }
              >
                v{e.version}
              </button>{" "}
              {e.actor} / {e.command.action} {e.command.test} {e.command.answer}{" "}
              {e.command.reason}
            </div>
          ))}
        </section>
        <section className="col-md-6">
          <h3>Reading history</h3>
          {v.readings.map((r) => (
            <p key={r.test}>
              {r.test} · {r.answer} · rev {r.revision}
              <button
                onClick={() =>
                  run(async () =>
                    show(
                      await api(
                        path + "/analysis?at=" + v.version + "&omit=" + r.test,
                      ),
                    ),
                  )
                }
              >
                Preview without {r.test}
              </button>
            </p>
          ))}
          {preview && (
            <>
              <h3>Temporary comparison</h3>
              <Finding f={preview} />
            </>
          )}
        </section>
      </div>
    </>
  );
}
function Desk({ role, logout }) {
  const [id, open] = useState(localStorage.folio || "citadel"),
    [c, save] = useState(null),
    [msg, note] = useState("");
  const { folio: s, set, error, refresh } = useFolio(id);
  const path = "api/folio/" + id;
  const run = async (fn) => {
    try {
      note("");
      await fn();
    } catch (e) {
      note(e.message);
    }
  };
  useEffect(() => {
    run(async () => save(await api("api/collection")));
  }, []);
  const send = (body) =>
    run(async () =>
      set(
        await api(path, {
          ...body,
          version: s.version,
          key: crypto.randomUUID(),
        }),
      ),
    );
  return (
    <main className="container py-4">
      <header>
        <b>PALIMPSEST / {role}</b>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            localStorage.folio = e.target.folio.value;
            open(localStorage.folio);
            store.dispatch(selection.actions.set([]));
          }}
        >
          <input
            name="folio"
            aria-label="Folio"
            defaultValue={id}
            pattern="[a-z0-9\\-]{1,40}"
            required
          />
          <button>Load</button>
        </form>
        <button onClick={logout}>Sign out</button>
      </header>
      <nav>
        <NavLink to="/">Reconstructions</NavLink>
        <NavLink to="/lab">Inspections</NavLink>
        <NavLink to="/ledger">Ledger</NavLink>
      </nav>
      {(msg || error) && (
        <p role="alert">
          {msg || error}
          <button onClick={refresh}>Refresh</button>
        </p>
      )}
      {s && c ? (
        <Folio.Provider value={{ s, c, path, id, run, send, role }}>
          <p>
            {c.name} / {id} / {s.phase} / v{s.version} · {s.budget} credits left
          </p>
          <Routes key={id}>
            <Route path="/" element={<Table />} />
            <Route path="/lab" element={<Lab />} />
            <Route path="/ledger" element={<Archive />} />
          </Routes>
        </Folio.Provider>
      ) : (
        <p>Reading the archive…</p>
      )}
    </main>
  );
}
function App() {
  const [role, enter] = useState(sessionStorage.role);
  return role ? (
    <Desk
      role={role}
      logout={() => {
        sessionStorage.clear();
        store.dispatch(selection.actions.set([]));
        enter("");
      }}
    />
  ) : (
    <Login enter={enter} />
  );
}
createRoot(document.getElementById("root")).render(
  <Provider store={store}>
    <HashRouter>
      <App />
    </HashRouter>
  </Provider>,
);
