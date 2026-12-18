(() => {
  const $ = (id) => document.getElementById(id);
  const fields = ["request-project", "request-prd", "request-design"];
  let boot,
    draft,
    acting = false;
  const key = "homepage-request-v2";
  const node = (tag, text, cls) => {
    const n = document.createElement(tag);
    n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  const message = (text) => {
    $("request-result").hidden = false;
    $("request-result").textContent = text;
  };
  function save() {
    try {
      sessionStorage.setItem(key, JSON.stringify(draft));
    } catch {}
  }
  // ---- 제작 방식 (engine) ----
  // /api/engines says which engines this server can run. `engineData` is null
  // until it answers and false when it can't be read (an older broker has no
  // such route): Claude then stays usable as before and the other engine is
  // off with a reason. The long names are the server's `label`.
  const ENGINES = ["claude", "agy"];
  const engineNames = {
    claude: "Claude Opus 5.5 + Higgsfield",
    agy: "Gemini Neon (agy)",
  };
  let engineData = null,
    engineAt = 0,
    engineLoading = null;
  function engineStates() {
    const out = {};
    for (const e of ENGINES) {
      const info = engineData ? engineData[e] : null;
      if (info && typeof info === "object")
        out[e] = {
          available: info.available === true,
          reason:
            info.available === true
              ? null
              : typeof info.reason === "string" && info.reason
                ? info.reason
                : "지금은 이 방식을 쓸 수 없습니다.",
          label:
            typeof info.label === "string" && info.label
              ? info.label
              : engineNames[e],
        };
      else if (e === "claude" && !engineData)
        out[e] = { available: true, reason: null, label: engineNames[e] };
      else
        out[e] = {
          available: false,
          reason:
            engineData === null
              ? "사용할 수 있는지 확인하고 있습니다."
              : "이 서버에서 방식 정보를 받지 못했습니다.",
          label: engineNames[e],
        };
    }
    return out;
  }
  // One request at a time; a fresh answer (20 s) is reused. The server keeps
  // its own result for about a minute.
  function loadEngines() {
    if (engineLoading) return engineLoading;
    if (engineData && Date.now() - engineAt < 20000) return Promise.resolve();
    const before = JSON.stringify(engineStates());
    engineLoading = api("/api/engines")
      .then(
        (data) => {
          engineData =
            data.engines && typeof data.engines === "object"
              ? data.engines
              : false;
        },
        () => {
          engineData = engineData || false;
        },
      )
      .then(() => {
        engineAt = Date.now();
        engineLoading = null;
        for (const id of Object.keys(pickers)) syncPicker(id);
        engineChanged();
        if (JSON.stringify(engineStates()) !== before)
          window.homepageRender?.();
      });
    return engineLoading;
  }
  window.homepageEngines = engineStates;
  // The three engine choices (request page, 다시 만들기, 작업 재개) are the
  // same two radios, built once into their <fieldset>. `keep` is an engine
  // that stays selectable while unavailable (the paused run's own engine),
  // `hints` a line under an option, `locked` turns the whole choice off.
  const pickers = {};
  function buildPicker(id) {
    const box = $(id);
    for (const e of ENGINES) {
      const label = node("label", "", "engine-option");
      label.dataset.engineOption = e;
      const input = document.createElement("input");
      input.type = "radio";
      input.name = id;
      input.value = e;
      input.checked = e === "claude";
      const text = node("span", "", "engine-option-text");
      const reason = node("span", "", "engine-option-reason");
      reason.id = `${id}-${e}-reason`;
      input.setAttribute("aria-describedby", reason.id);
      text.append(
        node("span", "", "engine-option-name"),
        node("span", "", "engine-option-hint"),
        reason,
      );
      label.append(input, text);
      box.append(label);
    }
    pickers[id] = { locked: false, keep: null, hints: {} };
    box.onchange = engineChanged;
    syncPicker(id);
  }
  const pickerInput = (id, e) =>
    $(id).querySelector(`input[type="radio"][value="${e}"]`);
  const picked = (id) =>
    ENGINES.find((e) => pickerInput(id, e).checked) ?? "claude";
  const pick = (id, e) => {
    pickerInput(id, ENGINES.includes(e) ? e : "claude").checked = true;
  };
  function syncPicker(id) {
    const states = engineStates(),
      o = pickers[id];
    const usable = (e) => states[e].available || o.keep === e;
    // A choice that became unusable moves to one that works, unless the
    // choice is locked to what was already sent.
    if (!o.locked && !usable(picked(id))) {
      const next = ENGINES.find(usable);
      if (next) pick(id, next);
    }
    for (const e of ENGINES) {
      const input = pickerInput(id, e),
        label = input.closest("label");
      input.disabled = o.locked || !usable(e);
      label.dataset.off = String(!usable(e));
      label.querySelector(".engine-option-name").textContent = states[e].label;
      const hint = label.querySelector(".engine-option-hint");
      hint.textContent = o.hints[e] ?? "";
      hint.hidden = !o.hints[e];
      const reason = label.querySelector(".engine-option-reason");
      reason.textContent = states[e].reason ?? "";
      reason.hidden = states[e].available;
    }
  }
  // A choice or the availability changed: the dialogs' buttons follow.
  // Called for a user's change (with the event) and when the engine states
  // arrive (without one).
  function engineChanged(event) {
    if (event?.target?.name === "variant-engine") variantAuto = false;
    executionButtons();
    variantButtons();
  }
  // How many projects are made at once: the pool's limit, 2 without a pool.
  const maxParallel = () => {
    const n = window.homepageSnapshot?.()?.pool?.max_parallel;
    return Number.isInteger(n) && n > 0 ? n : 2;
  };
  function directory() {
    $("request-directory").value = boot?.projects_root
      ? `${boot.projects_root}/${$("request-project").value || "프로젝트-ID"}`
      : "설정을 확인하세요";
  }
  function lock(value) {
    for (const id of fields) $(id).disabled = value;
    $("sample-fill").disabled = value;
    // The engine goes with the submit, so it stays open until that was sent
    // once (a retry must repeat the same request).
    pickers["request-engine"].locked = !!draft?.engine;
    if (draft?.engine) pick("request-engine", draft.engine);
    syncPicker("request-engine");
  }
  function newDraft(sample = false) {
    draft = null;
    try {
      sessionStorage.removeItem(key);
    } catch {}
    lock(false);
    $("request-result").hidden = true;
    $("request-agent-note").hidden = true;
    $("request-project").value = sample
      ? `move-in-cleaning-${Date.now().toString(36)}`
      : "";
    $("request-prd").value = sample ? boot.sample.prd : "";
    $("request-design").value = sample ? boot.sample.design : "";
    $("request-send").textContent = "초기화 후 homepage로 전송";
    pick("request-engine", "claude");
    syncPicker("request-engine");
    directory();
  }
  async function api(url, payload) {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(
        ["/api/projects/execute", "/api/projects/variant"].includes(url)
          ? 65000
          : 20000,
      ),
      ...(payload
        ? {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Homepage-Token": boot.csrf,
            },
            body: JSON.stringify(payload),
          }
        : {}),
    });
    const data = await res.json();
    if (!res.ok) {
      const e = new Error(`${data.message ?? data.error} (${data.error})`);
      e.code = data.error;
      throw e;
    }
    return data;
  }
  async function create(send) {
    if (acting) return;
    // A request already sent keeps its engine; a new one takes the choice,
    // which has to be usable now.
    const engine = draft?.engine ?? picked("request-engine");
    if (send && !draft?.engine && !engineStates()[engine].available) {
      message(
        `선택한 제작 방식을 지금 쓸 수 없습니다: ${engineStates()[engine].reason}\n다른 방식을 고르거나 잠시 뒤 다시 시도하세요.`,
      );
      return;
    }
    if (!draft) {
      const project_id = $("request-project").value.trim(),
        prd = $("request-prd").value,
        design = $("request-design").value;
      if (
        !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(project_id) ||
        !prd.trim() ||
        !design.trim()
      ) {
        message("프로젝트 ID, 요구사항, 디자인 지침을 입력하세요.");
        return;
      }
      draft = {
        project_id,
        prd,
        design,
        request_id: crypto.randomUUID(),
        root: boot.projects_root,
        initialized: false,
      };
      save();
      lock(true);
    }
    if (draft.root !== boot.projects_root) {
      message(
        "저장 경로 설정이 변경되었습니다. 기존 요청 경로를 확인한 뒤 새 요청을 작성하세요.",
      );
      return;
    }
    acting = true;
    for (const id of ["request-init", "request-send", "request-reset"])
      $(id).disabled = true;
    try {
      if (!draft.initialized) {
        message("디렉터리와 문서, 요청 JSON을 준비하고 있습니다…");
        const { project_id, prd, design, request_id } = draft;
        draft.receipt = await api("/api/projects/init", {
          project_id,
          prd,
          design,
          request_id,
        });
        draft.initialized = true;
        save();
      }
      $("request-send").textContent = "homepage로 전송 · 동일 요청 재사용";
      if (send) {
        message("브로커 CLI를 통해 homepage 큐에 접수하고 있습니다…");
        if (!draft.engine) {
          draft.engine = engine;
          save();
          lock(true);
        }
        // A broker without /api/engines takes project_id only and makes the
        // run with Claude, so the key is left out for it.
        const receipt = await api("/api/projects/submit", {
          project_id: draft.project_id,
          ...(draft.engine !== "claude" || engineData
            ? { engine: draft.engine }
            : {}),
        });
        const status = await api("/api/status");
        message(
          `접수 완료 · ${draft.project_id}\n방식: ${engineStates()[draft.engine].label}\n상태: ${receipt.status} · run: ${receipt.run_id}\n경로: ${draft.receipt.directory}\n${status.execution_enabled ? "실행 준비와 진행 상황은 프로젝트 상태에서 확인하세요." : "현재 실행 비활성 모드입니다. 큐에 접수했으며 에이전트는 아직 시작하지 않았습니다."}`,
        );
        draft.submitted = true;
        save();
        window.homepageRefresh?.();
      } else
        message(
          `초기화 완료 · 아직 큐에 전송하지 않았습니다.\n경로: ${draft.receipt.directory}\n문서: prd.md, design.md\n요청: ${draft.receipt.request_file}`,
        );
    } catch (e) {
      // Refused before anything was queued: the engine can be chosen again.
      if (e.code === "engine_unavailable" && draft) {
        delete draft.engine;
        save();
        lock(true);
        engineAt = 0;
        void loadEngines();
      }
      message(
        `요청 확인 필요: ${e.message}\n같은 버튼으로 재시도하면 기존 요청 ID를 재사용합니다. 기존 파일은 덮어쓰지 않습니다.`,
      );
    } finally {
      acting = false;
      for (const id of ["request-init", "request-send", "request-reset"])
        $(id).disabled = false;
    }
  }
  // The request page (#/request, shown by app.js): 대화로 만들기 (React
  // Concept) and 문서 직접 작성 share it. The chat only fills the document
  // fields; sending stays on the buttons below them.
  const onRequestPage = () => location.hash === "#/request";
  let requestTab = "chat",
    requestShown = false;
  const concept = {
    onUseDraft(d) {
      newDraft(false);
      $("request-project").value = d.project_id;
      $("request-prd").value = d.prd;
      $("request-design").value = d.design;
      directory();
      $("request-agent-note").hidden = false;
      showRequestTab("docs");
      $("request-docs").scrollTop = 0;
      $("request-project").focus({ preventScroll: true });
    },
    onManual: () => showRequestTab("docs"),
  };
  function renderConcept() {
    if (!window.BrokerUI) return;
    const el = window.BrokerUI.slot(
      "request-concept",
      "Concept",
      {
        ...concept,
        csrf: boot?.csrf ?? null,
        active: onRequestPage() && requestTab === "chat",
      },
      "cw-kit cwv-slot",
      true,
    );
    if (el.parentNode !== $("request-chat"))
      $("request-chat").replaceChildren(el);
  }
  function showRequestTab(tab) {
    requestTab = window.BrokerUI ? tab : "docs";
    document.querySelectorAll("[data-request-tab]").forEach((b) => {
      const on = b.dataset.requestTab === requestTab;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
    });
    $("request-chat").hidden = requestTab !== "chat";
    $("request-docs").hidden = requestTab !== "docs";
    $("request-foot").hidden = requestTab !== "docs";
    renderConcept();
  }
  // Coming onto the page (toolbar button, landing link or hero, back/forward,
  // reload): a kept init/submit request opens where its retry buttons are.
  // One that was already accepted has nothing to retry, so it doesn't pull
  // the page away from the chat (a sentence from the landing hero lands there).
  // The focus goes to the chat input (Concept focuses it when it becomes
  // active) or, on the document tab, to that tab.
  function enterRequest() {
    void loadEngines();
    showRequestTab(draft && !draft.submitted ? "docs" : requestTab);
    if (requestTab === "docs")
      $("request-tab-docs").focus({ preventScroll: true });
    // Already on the page (the toolbar button again): active doesn't change,
    // so Concept doesn't refocus.
    else if (requestShown)
      $("request-chat")
        .querySelector("[data-chat-input]")
        ?.focus({ preventScroll: true });
  }
  // Runs on every hash change and once the bootstrap answers. Read-only goes
  // back to the overview, as the toolbar button is off.
  function requestRoute() {
    if (boot && onRequestPage() && !boot.can_submit) {
      history.replaceState(null, "", "#/");
      window.homepageRender?.();
    }
    const shown = onRequestPage();
    $("request-open").setAttribute("aria-current", String(shown && "page"));
    if (boot && shown && !requestShown) enterRequest();
    else renderConcept();
    requestShown = !!boot && shown;
  }
  async function inspect(title, url, note) {
    $("inspect-title").textContent = title;
    $("inspect-note").textContent = note;
    $("inspect-data").textContent = "확인 중…";
    $("inspect-dialog").showModal();
    try {
      $("inspect-data").textContent = JSON.stringify(await api(url), null, 2);
    } catch (e) {
      $("inspect-data").textContent = e.message;
    }
  }
  let executionTarget,
    executionInfo,
    executionBusy = false,
    pendingExecution,
    // The run's own engine, known once its readiness answered.
    executionEngine = null;
  const executionKey = () =>
    `homepage-execution:${executionTarget.project_id}:${executionTarget.run_id}`;
  const executionMessage = (text) => {
    $("execution-result").hidden = false;
    $("execution-result").textContent = text;
  };
  // 제작 시작·작업 재개 with the other engine picked: this run is not started
  // or resumed. A new run of the same request is made with that engine and
  // this one stays as it is (queued or paused).
  const choosing = () =>
    ["start", "resume"].includes(executionInfo?.action) &&
    !!executionEngine &&
    !!engineData;
  const switching = () =>
    !!executionEngine &&
    !$("execution-engine").hidden &&
    picked("execution-engine") !== executionEngine;
  function executionButtons() {
    const o = pickers["execution-engine"];
    // The choice appears once the run's readiness answered, and only when
    // this server told which engines it has. An execute request whose result
    // is still unknown is settled first.
    $("execution-engine").hidden = !choosing();
    o.locked = executionBusy || !!pendingExecution;
    syncPicker("execution-engine");
    const other = switching();
    $("execution-switch").hidden = !other;
    // What this run is left as: a paused run stays paused, one that never
    // started stays in the queue.
    $("execution-switch").textContent =
      `이 방식으로 처음부터 새 실행을 만듭니다. 지금 실행은 ${executionInfo?.action === "resume" ? "일시정지로" : "큐 대기로"} 남습니다. 새 실행은 큐 대기 상태로 만들어지고, 제작은 그 화면의 제작 시작에서 준비를 확인한 뒤에 시작합니다.`;
    $("execution-refresh").disabled = executionBusy;
    $("execution-send").disabled =
      executionBusy ||
      (other
        ? !engineStates()[picked("execution-engine")].available
        : !(pendingExecution || executionInfo?.ready));
    $("execution-send").textContent = executionBusy
      ? other
        ? "새 실행을 만드는 중…"
        : "실행 요청 처리 중…"
      : other
        ? "이 방식으로 새 실행 만들기"
        : pendingExecution
          ? "같은 요청으로 결과 확인"
          : executionInfo?.action === "resume"
            ? "확인 후 작업 재개"
            : "확인 후 제작 시작";
  }
  async function checkExecution() {
    if (!executionTarget || executionBusy) return;
    executionBusy = true;
    executionInfo = null;
    executionButtons();
    $("execution-checks").textContent =
      "프로젝트와 실행 환경을 확인하고 있습니다…";
    try {
      boot = await api("/api/bootstrap");
      const info = await api(
        `/api/projects/${encodeURIComponent(executionTarget.project_id)}/execution`,
      );
      if (info.run_id !== executionTarget.run_id) {
        pendingExecution = null;
        info.ready = false;
        info.checks.unshift({
          ok: false,
          label: "실행 버전 변경",
          detail:
            "다른 run이 생성됐습니다. 창을 닫고 최신 프로젝트에서 다시 요청하세요.",
        });
      }
      executionInfo = info;
      // A run never changes its engine, so the other option makes a new run
      // instead. The first answer after opening selects the run's own
      // engine; a later re-check keeps what the user picked.
      const own = info.engine === "agy" ? "agy" : "claude";
      const resume = info.action === "resume";
      const o = pickers["execution-engine"];
      o.keep = own;
      o.hints = Object.fromEntries(
        ENGINES.map((e) => [
          e,
          e === own
            ? resume
              ? "지금 방식 · 멈춘 곳부터 이어서 진행"
              : "지금 방식 · 이 실행을 시작"
            : resume
              ? "처음부터 새 실행 만들기 · 지금 실행은 일시정지로 남음"
              : "새 실행 만들기 · 지금 실행은 큐 대기로 남음",
        ]),
      );
      $("execution-engine").querySelector("legend").textContent = resume
        ? "재개할 방식"
        : "제작할 방식";
      if (executionEngine !== own) pick("execution-engine", own);
      executionEngine = own;
      $("execution-title").textContent =
        info.action === "resume" ? "작업 재개 준비" : "홈페이지 제작 시작 준비";
      $("execution-target").textContent =
        `${info.project_id} · ${info.model} / ${info.effort} · 슬롯 ${info.slots_used}/${info.max_slots}`;
      $("execution-checks").replaceChildren();
      for (const c of info.checks) {
        const row = node("div", "", "group-row");
        const main = node("div", "", "check-main");
        main.append(node("strong", c.label), node("span", c.detail, "help"));
        const state = node("span", c.ok ? "확인됨" : "조치 필요", "badge");
        state.dataset.tone = c.ok ? "ok" : "warn";
        row.append(main, state);
        $("execution-checks").append(row);
      }
      $("execution-note").textContent =
        `${(info.blockers ?? []).map((b) => b.detail).join(" ")} ${(info.warnings ?? []).map((w) => w.detail).join(" ")} ${info.waiting_for_slot ? "현재 슬롯이 가득 차 있어 실행 요청 후 큐에서 대기합니다." : ""} ${info.note}`;
    } catch (e) {
      $("execution-checks").textContent =
        `준비 상태를 확인하지 못했습니다: ${e.message}`;
      $("execution-note").textContent =
        "브로커 연결을 확인하고 다시 시도하세요.";
    } finally {
      executionBusy = false;
      executionButtons();
    }
  }
  async function openExecution(id, run) {
    if (executionBusy) return;
    executionTarget = { project_id: id, run_id: run };
    pendingExecution = null;
    try {
      const saved = JSON.parse(sessionStorage.getItem(executionKey()));
      if (
        saved?.project_id === id &&
        saved?.run_id === run &&
        saved?.command_id
      )
        pendingExecution = saved;
    } catch {}
    $("execution-result").hidden = true;
    $("execution-title").textContent = "실행 준비";
    $("execution-target").textContent = id;
    $("execution-note").textContent = "";
    executionEngine = null;
    $("execution-engine").hidden = true;
    void loadEngines();
    $("execution-dialog").showModal();
    if (pendingExecution)
      executionMessage(
        "이전 요청의 결과를 확인해야 합니다. 같은 요청 ID로 확인하며 중복 실행하지 않습니다.",
      );
    await checkExecution();
  }
  async function sendExecution() {
    if (!executionBusy && switching()) {
      executionBusy = true;
      executionButtons();
      const made = await createVariant(
        executionTarget.project_id,
        picked("execution-engine"),
        executionMessage,
      );
      executionBusy = false;
      executionButtons();
      if (made) {
        $("execution-dialog").close();
        await showProject(made.project_id);
      }
      return;
    }
    if (executionBusy || (!pendingExecution && !executionInfo?.ready)) return;
    const request = pendingExecution ?? {
      ...executionTarget,
      action: executionInfo.action,
      command_id: crypto.randomUUID(),
    };
    pendingExecution = request;
    try {
      sessionStorage.setItem(executionKey(), JSON.stringify(request));
    } catch {}
    executionBusy = true;
    executionButtons();
    executionMessage(
      "브로커 CLI로 요청을 전달하고 있습니다. 같은 프로젝트를 다시 생성하지 마세요.",
    );
    try {
      const result = await api("/api/projects/execute", request);
      try {
        sessionStorage.removeItem(executionKey());
      } catch {}
      pendingExecution = null;
      executionMessage(
        `${result.action === "resume" ? "재개" : "시작"} 요청 접수 완료 · ${result.project_id}\n현재 run: ${result.run_id}\n실행은 큐 순서와 슬롯에 따라 진행됩니다. 실제 실행 여부는 프로젝트 상태에서 확인하세요.`,
      );
      executionInfo = null;
      window.homepageRefresh?.();
    } catch (e) {
      if (
        e.code &&
        ![
          "receipt_unknown",
          "command_indeterminate",
          "timeout",
          "disconnected",
          "cli_failed",
        ].includes(e.code)
      ) {
        try {
          sessionStorage.removeItem(executionKey());
        } catch {}
        pendingExecution = null;
        executionInfo = null;
        executionMessage(
          `실행하지 못했습니다: ${e.message}\n준비 상태를 다시 확인하세요.`,
        );
      } else
        executionMessage(
          `요청 결과 확인 필요: ${e.message}\n같은 요청으로 결과 확인을 누르세요. 새로운 요청 ID를 만들지 않습니다.`,
        );
    } finally {
      executionBusy = false;
      executionButtons();
    }
  }
  $("execution-refresh").onclick = checkExecution;
  $("execution-send").onclick = sendExecution;
  // ---- 다시 만들기: a new run (variant) of the same request ----
  // POST /api/projects/variant queues a new project and starts nothing. The
  // command ID is kept per (project, engine) until the result is known, so a
  // retry after a lost answer repeats the same request instead of making a
  // second run.
  const variantKey = (id, engine) => `homepage-variant:${id}:${engine}`;
  const unknownResult = [
    "receipt_unknown",
    "command_indeterminate",
    "timeout",
    "disconnected",
    "cli_failed",
    "storage_unknown",
    "variant_failed",
  ];
  async function createVariant(project_id, engine, say) {
    let request;
    try {
      request = JSON.parse(
        sessionStorage.getItem(variantKey(project_id, engine)),
      );
    } catch {}
    if (
      request?.project_id !== project_id ||
      request?.engine !== engine ||
      !request?.command_id
    )
      request = { project_id, engine, command_id: crypto.randomUUID() };
    try {
      sessionStorage.setItem(
        variantKey(project_id, engine),
        JSON.stringify(request),
      );
    } catch {}
    const forget = () => {
      try {
        sessionStorage.removeItem(variantKey(project_id, engine));
      } catch {}
    };
    say("브로커 CLI로 새 실행을 접수하고 있습니다. 창을 닫지 마세요.");
    try {
      const result = await api("/api/projects/variant", request);
      forget();
      return result;
    } catch (e) {
      if (e.code && !unknownResult.includes(e.code)) {
        forget();
        // A broker from before variants answers this route with not_found.
        say(
          e.code === "not_found"
            ? "이 브로커는 다시 만들기를 아직 지원하지 않습니다. 브로커를 업데이트한 뒤 다시 시도하세요."
            : `새 실행을 만들지 못했습니다: ${e.message}`,
        );
        if (e.code === "engine_unavailable") {
          engineAt = 0;
          void loadEngines();
        }
      } else
        say(
          `요청 결과 확인 필요: ${e.message}\n같은 버튼을 다시 누르면 같은 요청으로 결과를 확인합니다. 새 실행을 중복으로 만들지 않습니다.`,
        );
      return null;
    }
  }
  // The new run's page. Its project reaches the snapshot a moment after the
  // answer, so the list is read again before the route changes.
  async function showProject(id) {
    const has = () =>
      window.homepageSnapshot?.()?.projects.some((p) => p.project_id === id);
    for (let i = 0; i < 8 && !has(); i++) {
      await window.homepageRefresh?.();
      if (!has()) await new Promise((r) => setTimeout(r, 250));
    }
    location.hash = `#/p/${encodeURIComponent(id)}`;
    $("content").focus({ preventScroll: true });
    toast(
      `새 실행 ${id}을(를) 큐에 올렸습니다. 제작 시작을 눌러야 진행합니다.`,
    );
  }
  let variantTarget = null,
    variantBusy = false,
    // The dialog's own default still stands (the user picked nothing yet),
    // so it follows the engine states when they arrive.
    variantAuto = false,
    variantDefault = () => "claude";
  const variantMessage = (text) => {
    $("variant-result").hidden = false;
    $("variant-result").textContent = text;
  };
  function variantButtons() {
    const o = pickers["variant-engine"];
    if (variantAuto && !variantBusy && $("variant-dialog").open)
      pick("variant-engine", variantDefault());
    o.locked = variantBusy;
    syncPicker("variant-engine");
    $("variant-send").disabled =
      variantBusy ||
      !variantTarget ||
      !boot?.can_submit ||
      !engineStates()[picked("variant-engine")].available;
    $("variant-send").textContent = variantBusy
      ? "새 실행을 만드는 중…"
      : "새 실행 만들기";
  }
  // `engine` preselects one (the compare page's 실행 만들기). Without it the
  // choice starts on an engine this request has no run for yet, if this
  // server can use one, else on the run's own engine.
  function openVariant(id, engine) {
    if (variantBusy) return;
    const projects = window.homepageSnapshot?.()?.projects ?? [];
    const p = projects.find((x) => x.project_id === id);
    const requestId = p?.request_id ?? p?.variant?.request_id ?? id;
    const runs = projects.filter(
      (x) =>
        (x.request_id ?? x.variant?.request_id ?? x.project_id) === requestId,
    );
    variantTarget = id;
    $("variant-result").hidden = true;
    $("variant-target").textContent =
      requestId === id
        ? `요청 ${requestId} · 지금 실행 ${runs.length || 1}개`
        : `요청 ${requestId} · 지금 실행 ${runs.length || 1}개 · 입력 문서 출처 ${id}`;
    const o = pickers["variant-engine"];
    o.hints = Object.fromEntries(
      ENGINES.map((e) => {
        const n = runs.filter(
          (x) => (x.engine === "agy" ? "agy" : "claude") === e,
        ).length;
        return [e, n ? `이 요청의 실행 ${n}개` : "이 요청에 아직 없는 방식"];
      }),
    );
    const engineOf = (x) => (x?.engine === "agy" ? "agy" : "claude");
    variantDefault = () =>
      ENGINES.find(
        (e) =>
          engineStates()[e].available && !runs.some((x) => engineOf(x) === e),
      ) ?? engineOf(p);
    variantAuto = !engine;
    pick("variant-engine", engine ?? variantDefault());
    $("variant-dialog").showModal();
    variantButtons();
    void loadEngines();
  }
  $("variant-send").onclick = async () => {
    if (variantBusy || !variantTarget) return;
    variantBusy = true;
    // What is sent is what was shown: the default no longer moves.
    variantAuto = false;
    variantButtons();
    const made = await createVariant(
      variantTarget,
      picked("variant-engine"),
      variantMessage,
    );
    variantBusy = false;
    variantButtons();
    if (made) {
      $("variant-dialog").close();
      await showProject(made.project_id);
    }
  };
  let toastTimer;
  function toast(text, tone) {
    const t = $("toast");
    t.textContent = text;
    if (tone) t.dataset.tone = tone;
    else delete t.dataset.tone;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 4000);
  }
  async function focusProject(id) {
    if (!boot?.csrf) return;
    try {
      const r = await api("/api/projects/focus", { project_id: id });
      toast(`Herdr에서 ${id} workspace(${r.workspace_id})를 열었습니다.`);
    } catch (e) {
      toast(`Herdr에서 열지 못했습니다: ${e.message}`, "danger");
    }
  }
  window.homepage = {
    executeProject: openExecution,
    variantProject: openVariant,
    focusProject,
    inspectProject: (id) =>
      inspect(
        `${id} · JSON 상태`,
        `/api/projects/${encodeURIComponent(id)}/state`,
        "프로젝트의 meta.json, task.json, agents.json을 직접 읽고 run·revision을 대조합니다. 화면에 필요한 필드만 표시합니다.",
      ),
  };
  document
    .querySelectorAll("[data-close]")
    .forEach((b) => (b.onclick = () => $(b.dataset.close).close()));
  $("request-open").onclick = () => {
    if (onRequestPage()) enterRequest();
    else location.hash = "#/request";
  };
  document
    .querySelectorAll("[data-request-tab]")
    .forEach((b) => (b.onclick = () => showRequestTab(b.dataset.requestTab)));
  // Tabs pattern (chat widget v2 spec 9.2): one tab stop, ←→ and Home/End
  // move and select at once.
  document.querySelector(".request-tabs").onkeydown = (e) => {
    const tabs = [...document.querySelectorAll("[data-request-tab]")];
    const i = tabs.indexOf(document.activeElement);
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: -1 }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault();
    showRequestTab(tabs.at(to % tabs.length).dataset.requestTab);
    document.querySelector(`[data-request-tab="${requestTab}"]`).focus();
  };
  window.addEventListener("hashchange", requestRoute);
  // The page is drawn at once so a reload on #/request shows it before the
  // bootstrap answers: the widget mounts (it starts once the action token is
  // known) and a kept init/submit request (restored below) opens its tab.
  let kept = false;
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    kept = !!saved?.request_id && !saved.submitted;
  } catch {}
  $("request-chat-missing").hidden = !!window.BrokerUI;
  for (const id of ["request-engine", "execution-engine", "variant-engine"])
    buildPicker(id);
  showRequestTab(kept ? "docs" : "chat");
  requestRoute();
  $("sample-fill").onclick = () => newDraft(true);
  $("request-reset").onclick = () => newDraft(false);
  $("request-project").oninput = directory;
  $("request-init").onclick = () => create(false);
  $("request-send").onclick = () => create(true);
  $("checks-open").onclick = () =>
    inspect(
      "실행 환경 상태 체크",
      "/api/checks",
      "플러그인 연결과 자동 구성 상태를 확인합니다. 실제 생성이나 모델 호출은 수행하지 않습니다.",
    );
  $("help-open").onclick = () => {
    // Drawn again on opening: the limit it states comes from the snapshot.
    if (boot) help();
    $("help-dialog").showModal();
  };
  function help() {
    const target = $("help-content");
    target.replaceChildren();
    const section = (title, body, command) => {
      const d = node("section", "", "help-section");
      d.append(node("h3", title, "heading"), node("p", body, "help"));
      if (command) {
        d.append(node("pre", command, "json-output"));
        const b = node("button", "명령 복사", "btn btn-sm");
        b.onclick = async () => {
          try {
            await navigator.clipboard.writeText(command);
            b.textContent = "복사됨";
          } catch {
            b.textContent = "명령을 선택해 복사하세요";
          }
        };
        d.append(b);
      }
      target.append(d);
    };
    section(
      "1. 프로젝트 초기화와 샘플 요청",
      "제작 요청 → 샘플 요청 채우기 → 문서와 경로 검토 → 초기화만 또는 초기화 후 전송. 샘플은 가상의 입주청소 업체 홈페이지입니다. 실제로 계산되는 견적 계산기와 예약 문의 폼, Higgsfield 이미지 최대 8장(영상 없음)을 요구합니다. 초기화는 새 폴더와 문서·요청 JSON, 실행 설정을 자동 생성합니다. homepage 세션, PM 1명, Opus 5.5 high, 번들 homepage-studio 스킬과 Claude MCP가 연결됩니다. 웹 버튼은 broker CLI로 접수하고, 스케줄러가 Herdr CLI의 homepage 세션에서 실행합니다.",
    );
    section(
      "2. 프로젝트 경로와 지속 설정",
      `최종 프로젝트 경로는 필수이며 ${boot.projects_root}/프로젝트-ID로 자동 결정됩니다. 소스는 app/에 생성합니다. 아래 내용은 전체 설정 예시가 아니라 병합할 항목입니다. ${boot.config_file}에 저장하거나 HOMEPAGE_CONFIG로 별도 설정을 지정하세요. 재시작해야 반영됩니다.`,
      JSON.stringify(
        {
          projectsRoot: boot.projects_root,
          web: { enabled: true, port: 7318 },
        },
        null,
        2,
      ),
    );
    section(
      "PM 오케스트레이터와 에이전트 구성",
      "새 실행은 프로젝트마다 Herdr PM pane 하나만 생성합니다. Claude를 최소 옵션으로 실행한 뒤 Herdr agent prompt로 지침 파일과 작업 파일을 읽도록 전달합니다. PM이 같은 세션에서 디자인, 카피, 이미지 생성, 구현을 직접 하며 스크린샷을 보면서 고칩니다. 작업은 방향 정하기 → 첫 화면 → 전체 완성의 3개입니다. 신규 PM에 homepage-studio를 명시적으로 로드하며, 화면 확인은 look.py 스크린샷으로 첫 화면 최대 2회, 전체 완성 최대 3회와 최종 1회입니다. 이미지 생성을 병렬로 돌릴 때만 Claude 내부 에이전트를 쓰며, 작업별 상태 보고는 PM이 담당합니다. 기존 3개 pane 실행은 보존하고 새 프로젝트·피드백 실행부터 적용합니다.",
    );
    section(
      "제작 방식과 다시 만들기",
      "제작 방식은 두 가지입니다: Claude Opus 5.5 + Higgsfield(기본)와 agy 터미널의 Gemini Neon. 제작 요청의 문서 직접 작성 탭에서 접수할 때 고르고, 이 서버에서 쓸 수 없는 방식은 꺼진 채 이유가 보입니다. 한 실행의 방식은 바뀌지 않습니다. 프로젝트 상세의 다시 만들기는 같은 문서로 새 실행을 만들어 큐에 올리기만 하며(프로젝트 ID는 요청-방식-번호), 제작은 새 실행 화면의 제작 시작으로 시작합니다. 다시 만들기 창은 그 요청에 아직 없는 방식을 먼저 골라 둡니다. 제작 시작 창과 작업 재개 창에서도 방식을 고를 수 있고, 다른 방식을 고르면 시작·재개 대신 그 방식의 새 실행을 만들며 원래 실행은 그대로(큐 대기 또는 일시정지) 남습니다. 같은 요청의 실행이 둘 이상이면 상세 화면의 비교에서 방식·상태·걸린 시간·최종 스크린샷을 나란히 봅니다.",
    );
    section(
      "대시보드 화면",
      `목록 열은 상태별(진행 중·큐 대기·일시정지·검토 대기·종료)로 묶습니다. 진행 중 카드에는 direction → first-screen → build-out 3단계 막대, PM 터미널 미러(2초 갱신), 최근 look.py 스크린샷이 보입니다. 상세 화면은 터미널을 1초마다 읽고, 회차별 스크린샷과 생성 이미지, events.jsonl 활동 기록을 보여줍니다. 태스크가 진행 중인데 PM이 ${boot.stall_after_minutes}분 넘게 working 상태가 아니면 응답 없음 경고를 띄우고 Herdr 알림을 한 번 보냅니다(stallAfterMinutes로 1~120분 조정). Herdr에서 열기는 해당 workspace로 Herdr 화면만 전환하며 작업 상태는 바꾸지 않습니다. 구조 탭은 시스템 구성, 제작 흐름, 11개 실행 상태를 그림으로 보여줍니다.`,
    );
    section(
      "3. 상태와 사용자 입력",
      "진행 상태는 broker-checkpoint.json을 기반으로 실시간 수신합니다. 연결 지연 시 2초 간격 조회로 전환합니다. 현재 진행에는 Herdr 실행 상태와 담당 작업, 최근 작업 보고가 표시되며 실제 실행 중인 태스크에만 로딩 효과가 적용됩니다. 프로젝트의 JSON 상태 확인은 meta/task/agents 파일의 revision·run 일치를 검사합니다. queued=접수 대기, running=제작 중, waiting_input=입력 필요, paused=명시적 재개 필요, review_pending=사용자 검토 대기입니다. 에이전트 유휴는 제작 완료와 다릅니다. 질문 답변은 프로젝트 상세의 답변 폼에서 보내며, 브로커가 CLI answer와 같은 형식 검사를 합니다. 일시정지된 작업은 질문에 먼저 답한 뒤 작업 재개를 누릅니다. 문서 갱신(apply-inputs)·취소·피드백은 브로커 CLI로 전달합니다.",
    );
    section(
      "4. 상태 체크와 실행 전제",
      `제작 시작 또는 작업 재개에서 문서 준비와 플러그인 준비 두 항목만 확인합니다. 실행 구성은 자동 준비되며 설치된 Claude의 Higgsfield MCP를 그대로 사용합니다. 시작한 프로젝트만 실행하고 동시 제작 한도(지금 ${maxParallel()}개)를 넘으면 대기합니다. 별도 stdio MCP 설정은 선택 사항입니다. homepage-studio의 필수 번들 파일이 없으면 재설치를 안내하고, 화면 캡처에 쓰는 Python Playwright 누락은 경고만 표시합니다. 메인 화면의 MCP 서버 패널에서 설치된 서버 목록과 Higgsfield 연결을 자동 검사합니다. 최근 결과를 60초간 공유하고 다시 확인 버튼으로 갱신합니다. 연결됨은 접속 검사 결과이며, 각 에이전트의 도구 로딩과 실제 이미지 생성 완료는 작업 보고로 확인합니다. 실제 인증 오류나 미응답 질문은 작업 상태에 표시됩니다.`,
    );
    section(
      "5. 공개 GitHub에서 플러그인 설치",
      `Node 24+, Herdr 0.8.0+가 필요합니다. homepage 세션을 연 뒤 설치합니다. 설치 명령은 저장소의 릴리스를 내려받아 의존성과 UI를 빌드합니다. 버전 ${boot.version}.`,
      `herdr --session homepage\nherdr --session homepage plugin install ${boot.repository} --ref v${boot.version} --yes`,
    );
    section(
      "6. 플러그인 시작과 웹 UI",
      "homepage 작업공간 안에서 실행하세요. 기본 웹 주소는 http://127.0.0.1:7318입니다. 브로커 시작 시 기존 프로젝트의 실행 구성도 자동 준비합니다. 제작은 프로젝트에서 시작·재개해야 진행됩니다.",
      "herdr --session homepage plugin action invoke start --plugin herdr-homepage-broker\nherdr --session homepage plugin action invoke open-web --plugin herdr-homepage-broker\nherdr --session homepage plugin action invoke web-status --plugin herdr-homepage-broker",
    );
    section(
      "7. 플러그인 업데이트",
      "진행 작업을 먼저 확인합니다. Stop homepage broker 액션은 활성 작업이 있으면 중지를 거부합니다. Herdr 0.9.3에는 plugin update가 없으므로 원하는 태그로 다시 install합니다. localhost 상태·프로젝트는 설치 폴더 밖에 보존됩니다. 재시작 후 미완료 run은 명시적으로 resume해야 합니다. 이미 실행 중인 Claude PM에는 새 스킬을 강제로 주입하지 않으며 새 프로젝트·피드백 run부터 적용합니다. 로컬 link에서 전환 시 link만 해제한 뒤 설치합니다.",
      `herdr --session homepage plugin action invoke stop --plugin herdr-homepage-broker\nherdr --session homepage plugin install ${boot.repository} --ref v${boot.version} --yes\nherdr --session homepage plugin action invoke start --plugin herdr-homepage-broker`,
    );
    section(
      "8. Herdr 자체 업데이트와 문제 해결",
      "플러그인 업데이트와 Herdr 프로그램 업데이트는 별도입니다. Herdr 자체 업데이트가 필요할 때만 herdr update를 사용하세요. stop은 브로커 종료 명령입니다. ENOENT / broker.sock이면 start 액션으로 다시 시작하세요. 보드의 r은 프로젝트 재개입니다. 포트 충돌은 web.port를 바꾸고 브로커를 재시작합니다. JSON 불일치는 잠시 후 재조회합니다. 기존 프로젝트 파일·상태 JSON을 직접 삭제하여 초기화하지 마세요.",
      "herdr --version\nherdr --session homepage plugin list --json\nherdr --session homepage plugin log list --plugin herdr-homepage-broker",
    );
    const a = node("a", "GitHub 소스와 설치 문서", "btn");
    a.href = `https://github.com/${boot.repository}`;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    target.append(a);
  }
  api("/api/bootstrap")
    .then((data) => {
      boot = data;
      window.homepageBoot = data;
      window.homepageRender?.();
      void loadEngines();
      $("request-open").disabled = !data.can_submit;
      directory();
      help();
      try {
        const saved = JSON.parse(sessionStorage.getItem(key));
        if (saved?.request_id) {
          draft = saved;
          $("request-project").value = saved.project_id;
          $("request-prd").value = saved.prd;
          $("request-design").value = saved.design;
          lock(true);
          directory();
          message(
            saved.submitted
              ? "이 요청은 이미 접수했습니다. 다른 홈페이지를 요청하려면 새 요청 작성을 선택하세요."
              : "이전 요청이 보존되어 있습니다. 동일 요청으로 재시도하거나 새 요청 작성을 선택하세요.",
          );
          if (saved.submitted)
            $("request-send").textContent =
              "homepage로 전송 · 동일 요청 재사용";
        }
      } catch {}
      showRequestTab(draft && !draft.submitted ? "docs" : "chat");
      requestRoute();
    })
    .catch(() => {
      $("help-content").textContent =
        "초기 설정을 불러오지 못했습니다. 페이지를 새로고침하거나 브로커 버전을 확인하세요.";
    });
})();
