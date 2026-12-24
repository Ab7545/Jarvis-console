// ===========================================================================
// SECTION 0: DOM REFERENCES & SESSION STATE
// ===========================================================================
const lockScreen = document.getElementById("lock-screen");
const consoleUI = document.getElementById("console-ui");
const pinInput = document.getElementById("pin-input");
const endpointInput = document.getElementById("endpoint-input");
const unlockBtn = document.getElementById("unlock-btn");
const authError = document.getElementById("auth-error");

const chatStream = document.getElementById("chat-stream");
const promptInput = document.getElementById("prompt-input");
const sendBtn = document.getElementById("send-btn");
const micBtn = document.getElementById("mic-btn");
const ttsToggle = document.getElementById("tts-toggle");
const lockBtn = document.getElementById("lock-btn");
const telemetryBar = document.getElementById("telemetry-bar");
const statusDot = document.getElementById("status-dot");

const modeFastBtn = document.getElementById("mode-fast");
const modeDebugBtn = document.getElementById("mode-debug");
const projectSelect = document.getElementById("project-select");
const approvalBar = document.getElementById("approval-bar");
const approveBtn = document.getElementById("approve-btn");
const denyBtn = document.getElementById("deny-btn");

let voiceEnabled = true;
let activeMode = "fast"; // "fast" | "debug"

function setOrbState(state) {
  window.setJarvisOrbMode?.(state);
}

// ===========================================================================
// SECTION 1: PIN HANDSHAKE, PROJECT DISCOVERY & SESSION LOCK
// ===========================================================================
async function loadProjects(apiUrl, pin) {
  try {
    const res = await fetch(`${apiUrl}/projects`, {
      headers: { "X-Stark-Pin": pin },
    });
    if (!res.ok) return;
    const data = await res.json();
    const list = Array.isArray(data.projects) ? data.projects : [];
    projectSelect.innerHTML = `<option value="">ALL PROJECTS</option>`;
    list.forEach((proj) => {
      const opt = document.createElement("option");
      opt.value = proj;
      opt.textContent = proj;
      projectSelect.appendChild(opt);
    });
  } catch (err) {
    // Non-fatal: keep ALL PROJECTS default
  }
}

async function verifyAndUnlock(pin, apiUrl, silent) {
  if (!pin) {
    if (!silent) authError.textContent = "ENTER SECURITY PIN";
    return;
  }
  authError.textContent = "VERIFYING HANDSHAKE...";
  try {
    const res = await fetch(`${apiUrl}/verify_pin`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Stark-Pin": pin },
    });
    if (!res.ok) throw new Error("INVALID PIN");

    const info = await res.json();
    sessionStorage.setItem("jarvis_pin", pin);
    sessionStorage.setItem("jarvis_api", apiUrl);

    lockScreen.classList.add("hidden");
    consoleUI.classList.remove("hidden");
    statusDot.classList.remove("offline");
    telemetryBar.textContent = `LINK: ENCRYPTED • DOCS INDEXED: ${info.docs_indexed ?? "ACTIVE"} • RTX 4060`;
    authError.textContent = "";
    setOrbState("idle");
    window.dispatchEvent(new Event("resize"));
    loadProjects(apiUrl, pin);
  } catch (err) {
    sessionStorage.removeItem("jarvis_pin");
    authError.textContent = "ACCESS DENIED: INVALID PIN OR MAINFRAME OFFLINE";
  }
}

lockBtn.addEventListener("click", () => {
  sessionStorage.removeItem("jarvis_pin");
  pinInput.value = "";
  window.speechSynthesis?.cancel();
  approvalBar.classList.add("hidden");
  setOrbState("idle");
  consoleUI.classList.add("hidden");
  lockScreen.classList.remove("hidden");
});

// ===========================================================================
// SECTION 2: VOICE OUTPUT TOGGLE & BRITISH TTS ENGINE
// ===========================================================================
ttsToggle.addEventListener("click", () => {
  voiceEnabled = !voiceEnabled;
  if (!voiceEnabled) {
    window.speechSynthesis?.cancel();
    setOrbState("idle");
  }
  ttsToggle.textContent = voiceEnabled ? "🔊 VOICE ON" : "🔇 MUTED";
});

function speakBritish(text) {
  if (!voiceEnabled || !("speechSynthesis" in window) || !text) {
    setOrbState("idle");
    return;
  }
  // Skip reading giant code blocks aloud in DEBUG mode
  const spoken = text.replace(/```[\s\S]*?```/g, " Code block displayed on screen. ").trim();
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(spoken);
  const voices = window.speechSynthesis.getVoices();
  const ukVoice =
    voices.find((v) => v.lang === "en-GB" && v.name.includes("Daniel")) ||
    voices.find((v) => v.lang === "en-GB");
  if (ukVoice) utter.voice = ukVoice;
  utter.pitch = 0.88;
  utter.rate = 1.02;

  utter.onstart = () => setOrbState("speaking");
  utter.onend = () => setOrbState("idle");
  utter.onerror = () => setOrbState("idle");

  window.speechSynthesis.speak(utter);
}

// ===========================================================================
// SECTION 3: CHAT STREAM, CODE BLOCKS, COPY BUTTONS & TRACE BADGE
// ===========================================================================
function renderMessageContent(container, text) {
  container.innerHTML = "";
  const regex = /```(\w*)\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      const span = document.createElement("span");
      span.textContent = text.slice(lastIndex, match.index);
      container.appendChild(span);
    }

    const lang = match[1] || "code";
    const codeText = (match[2] || "").replace(/\n$/, "");

    const block = document.createElement("div");
    block.className = "code-block";

    const header = document.createElement("div");
    header.className = "code-header";

    const langSpan = document.createElement("span");
    langSpan.textContent = lang.toUpperCase();

    const copyBtn = document.createElement("button");
    copyBtn.className = "copy-btn";
    copyBtn.type = "button";
    copyBtn.textContent = "COPY";
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(codeText);
        copyBtn.textContent = "COPIED";
        setTimeout(() => (copyBtn.textContent = "COPY"), 1400);
      } catch {
        copyBtn.textContent = "ERR";
      }
    });

    header.appendChild(langSpan);
    header.appendChild(copyBtn);

    const pre = document.createElement("pre");
    const code = document.createElement("code");
    code.textContent = codeText;
    pre.appendChild(code);

    block.appendChild(header);
    block.appendChild(pre);
    container.appendChild(block);

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    const tail = document.createElement("span");
    tail.textContent = text.slice(lastIndex);
    container.appendChild(tail);
  }
}

function appendTraceBadge(wrapper, trace, fallbackTags) {
  if (!trace && !fallbackTags) return;

  const badge = document.createElement("div");
  badge.className = "badge trace-pill";

  if (!trace) {
    badge.textContent = `⚡ ${fallbackTags}`;
    wrapper.appendChild(badge);
    return;
  }

  const modeLabel = (trace.mode || "fast").toUpperCase();
  const projLabel = trace.project || "ALL";
  const latency = trace.latency_ms != null ? `${trace.latency_ms}ms` : "—";
  badge.textContent = `▸ ${modeLabel} • ${projLabel} • ${latency}`;

  const details = document.createElement("div");
  details.className = "trace-details hidden";
  details.textContent =
    `mode: ${modeLabel}\n` +
    `project: ${projLabel}\n` +
    `kb_hit: ${trace.kb_hit ? "true" : "false"}\n` +
    `tool: ${trace.tool || "local_only"}\n` +
    `latency_ms: ${trace.latency_ms ?? "n/a"}`;

  badge.addEventListener("click", () => {
    const open = !details.classList.contains("hidden");
    details.classList.toggle("hidden", open);
    badge.textContent = `${open ? "▸" : "▾"} ${modeLabel} • ${projLabel} • ${latency}`;
  });

  wrapper.appendChild(badge);
  wrapper.appendChild(details);
}

function appendMessage(role, text, metaBadge = "") {
  const wrapper = document.createElement("div");
  wrapper.className = `msg ${role}`;
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  renderMessageContent(bubble, text);
  wrapper.appendChild(bubble);

  if (metaBadge) {
    const badge = document.createElement("div");
    badge.className = "badge";
    badge.textContent = metaBadge;
    wrapper.appendChild(badge);
  }
  chatStream.appendChild(wrapper);
  chatStream.scrollTop = chatStream.scrollHeight;
  return bubble;
}

// ===========================================================================
// SECTION 4: DIRECTIVE DISPATCH & BACKEND UPLINK (/ask)
// ===========================================================================
function updateApprovalBar(replyText) {
  const low = (replyText || "").toLowerCase();
  const needsConfirm =
    low.includes("confirmation required") ||
    low.includes("confirm deleting") ||
    low.includes("confirm moving") ||
    low.includes("would you like to confirm");
  approvalBar.classList.toggle("hidden", !needsConfirm);
}

async function sendDirective(customText = null) {
  const text = (customText ?? promptInput.value).trim();
  if (!text) return;
  if (!customText) promptInput.value = "";
  approvalBar.classList.add("hidden");

  appendMessage("user", text);
  const botBubble = appendMessage("jarvis", "Processing neural telemetry...");
  setOrbState("thinking");

  const pin = sessionStorage.getItem("jarvis_pin");
  const apiUrl = sessionStorage.getItem("jarvis_api");
  const selectedProject = projectSelect.value || null;

  try {
    const res = await fetch(`${apiUrl}/ask`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Stark-Pin": pin,
      },
      body: JSON.stringify({
        text,
        mode: activeMode,
        project: selectedProject,
        telemetry: { device_id: "web_hud", client_timestamp: new Date().toISOString() },
      }),
    });

    if (res.status === 401) {
      setOrbState("idle");
      botBubble.textContent = "Security session expired. Please re-authenticate.";
      return;
    }

    const data = await res.json();
    const reply = data.reply || "No response from mainframe.";
    renderMessageContent(botBubble, reply);

    const tags = [data.tool_invoked, data.action].filter(Boolean).join(" • ");
    appendTraceBadge(botBubble.parentElement, data.trace, tags);
    updateApprovalBar(reply);

    chatStream.scrollTop = chatStream.scrollHeight;
    speakBritish(reply);
  } catch (e) {
    statusDot.classList.add("offline");
    setOrbState("idle");
    botBubble.textContent = "Mainframe uplink interrupted. Verify HP Omen tunnel status.";
  }
}

// ===========================================================================
// SECTION 5: VOICE INPUT (STT) & MODE SWITCHING
// ===========================================================================
function setMode(mode) {
  activeMode = mode === "debug" ? "debug" : "fast";
  modeFastBtn.classList.toggle("active", activeMode === "fast");
  modeDebugBtn.classList.toggle("active", activeMode === "debug");
  promptInput.placeholder =
    activeMode === "debug" ? "Describe issue to debug (offline)..." : "Enter directive, sir...";
}

modeFastBtn.addEventListener("click", () => setMode("fast"));
modeDebugBtn.addEventListener("click", () => setMode("debug"));

approveBtn.addEventListener("click", () => sendDirective("confirm"));
denyBtn.addEventListener("click", () => sendDirective("cancel"));

const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SpeechRec) {
  const rec = new SpeechRec();
  rec.lang = "en-US";
  micBtn.addEventListener("click", () => {
    micBtn.classList.add("listening");
    rec.start();
  });
  rec.onresult = (e) => {
    micBtn.classList.remove("listening");
    const transcript = e.results[0][0].transcript;
    sendDirective(transcript);
  };
  rec.onerror = () => micBtn.classList.remove("listening");
  rec.onend = () => micBtn.classList.remove("listening");
} else {
  micBtn.style.display = "none";
}

// ===========================================================================
// SECTION 6: EVENT BINDINGS & SESSION RESTORE
// ===========================================================================
unlockBtn.addEventListener("click", () => {
  verifyAndUnlock(pinInput.value.trim(), endpointInput.value.trim().replace(/\/$/, ""), false);
});
pinInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") unlockBtn.click();
});
sendBtn.addEventListener("click", () => sendDirective());
promptInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") sendDirective();
});
document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => sendDirective(chip.dataset.cmd));
});

window.addEventListener("DOMContentLoaded", () => {
  const savedPin = sessionStorage.getItem("jarvis_pin");
  const savedUrl = sessionStorage.getItem("jarvis_api");
  if (savedUrl) endpointInput.value = savedUrl;
  if (savedPin) verifyAndUnlock(savedPin, endpointInput.value, true);
});
