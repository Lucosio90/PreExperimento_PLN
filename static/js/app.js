(() => {
    const STORAGE_KEY = "alerta_segura_sesion_v2";
    const HOLD_SOS_MS = 2000;
    const COUNTDOWN_SECONDS = 3;
    const MAX_VOICE_MS = 8000;
    const CIRCLE_CIRCUMFERENCE = 2 * Math.PI * 92;

    const ESTADOS_ATENCION = [
        { valor: "Pendiente", cls: "pendiente", icon: "clock" },
        { valor: "En camino", cls: "en-camino", icon: "navigation" },
        { valor: "Atendido", cls: "atendido", icon: "check-circle-2" },
    ];

    // ==================== VISTAS PRINCIPALES ====================
    const authView = document.getElementById("auth-view");
    const vecinoView = document.getElementById("vecino-view");
    const seguridadView = document.getElementById("seguridad-view");

    // Auth DOM
    const authTabs = document.querySelectorAll(".auth-tab");
    const roleBtns = document.querySelectorAll(".role-btn");
    const authError = document.getElementById("auth-error");
    const authErrorText = document.getElementById("auth-error-text");
    const formRegVecino = document.getElementById("form-register-vecino");
    const formRegSeguridad = document.getElementById("form-register-seguridad");
    const formLogin = document.getElementById("form-login");
    const regVecTipo = document.getElementById("reg-vec-tipo");
    const labelVecUbicacion = document.getElementById("label-vec-ubicacion");
    const regVecUbicacion = document.getElementById("reg-vec-ubicacion");
    const loginTelefonoGroup = document.getElementById("login-telefono-group");
    const loginTelefonoInput = document.getElementById("login-telefono");

    // Vecino DOM
    const vecinoLogoutBtn = document.getElementById("vecino-logout-btn");
    const vecinoOrgNombre = document.getElementById("vecino-org-nombre");
    const vecinoUbicacionInterna = document.getElementById("vecino-ubicacion-interna");
    const vecinoOrgCodigo = document.getElementById("vecino-org-codigo");
    const vecinoUserLabel = document.getElementById("vecino-user-label");
    const statusClock = document.getElementById("status-clock");
    const gpsSelect = document.getElementById("gps-preset-select");
    const gpsCoordsDisplay = document.getElementById("gps-coords-display");
    const gpsStatusTitle = document.getElementById("gps-status-title");
    const phoneScreen = document.getElementById("phone-screen");

    const sosButton = document.getElementById("sos-button");
    const sosSublabel = document.getElementById("sos-sublabel");
    const sosProgressBar = document.getElementById("sos-progress-bar");
    const sosAlertBanner = document.getElementById("sos-alert-banner");
    const countdownOverlay = document.getElementById("countdown-overlay");
    const countdownNumber = document.getElementById("countdown-number");
    const countdownCancelBtn = document.getElementById("countdown-cancel-btn");

    const voiceButton = document.getElementById("voice-button");
    const voiceTitle = document.getElementById("voice-title");
    const voiceSubtitle = document.getElementById("voice-subtitle");
    const recordingMeter = document.getElementById("recording-meter");
    const recordingTimer = document.getElementById("recording-timer");
    const recordingBar = document.getElementById("recording-bar");
    const audioFileInput = document.getElementById("audio-file-input");

    const processingCard = document.getElementById("processing-card");
    const processingTitle = document.getElementById("processing-title");
    const resultCard = document.getElementById("result-card");
    const resultSeverityBadge = document.getElementById("result-severity-badge");
    const resultSource = document.getElementById("result-source");
    const resultStatusMsg = document.getElementById("result-status-msg");
    const resultTranscript = document.getElementById("result-transcript");
    const resultLatency = document.getElementById("result-latency");
    const resultKeywords = document.getElementById("result-keywords");
    const resultGpsFooter = document.getElementById("result-gps-footer");

    const datasetDrawer = document.getElementById("dataset-drawer");
    const drawerToggle = document.getElementById("drawer-toggle");
    const datasetAudioPlayer = document.getElementById("dataset-audio-player");

    // Seguridad DOM
    const secLogoutBtn = document.getElementById("sec-logout-btn");
    const secTipoEntidad = document.getElementById("sec-tipo-entidad");
    const secNombreEntidad = document.getElementById("sec-nombre-entidad");
    const secCodigoUnico = document.getElementById("sec-codigo-unico");
    const copyCodeBtn = document.getElementById("copy-code-btn");
    const copyCodeText = document.getElementById("copy-code-text");
    const wsStatusPill = document.getElementById("ws-status-pill");
    const wsStatusText = document.getElementById("ws-status-text");
    const secActivateChannelBtn = document.getElementById("sec-activate-channel-btn");
    const secChannelBtnText = document.getElementById("sec-channel-btn-text");
    const secCriticalAlarmBanner = document.getElementById("sec-critical-alarm-banner");
    const criticalAlarmDetail = document.getElementById("critical-alarm-detail");
    const silenceAlarmBtn = document.getElementById("silence-alarm-btn");

    const secWelcomeBanner = document.getElementById("sec-welcome-code-banner");
    const secBannerCode = document.getElementById("sec-banner-code");
    const secBannerClose = document.getElementById("sec-banner-close");
    const countAlta = document.getElementById("count-alta");
    const countMedia = document.getElementById("count-media");
    const countBaja = document.getElementById("count-baja");
    const secEmptyState = document.getElementById("sec-empty-state");
    const emptyOrgCode = document.getElementById("empty-org-code");
    const secAlertList = document.getElementById("sec-alert-list");
    const secMapEl = document.getElementById("sec-tactical-map");
    const secMapCenterBtn = document.getElementById("sec-map-center-btn");
    const secMapSubtitle = document.getElementById("sec-map-subtitle");
    const exportExcelBtn = document.getElementById("export-excel-btn");
    const exportExcelText = document.getElementById("export-excel-text");

    const secPushToast = document.getElementById("sec-push-toast");
    const pushSeverityBadge = document.getElementById("push-severity-badge");
    const pushCloseBtn = document.getElementById("push-close-btn");
    const pushTranscript = document.getElementById("push-transcript");
    const pushReporter = document.getElementById("push-reporter");
    const pushGps = document.getElementById("push-gps");

    // ==================== ESTADO DE APLICACIÓN ====================
    let activeTab = "register";
    let activeRole = "vecino";
    let currentSession = null;
    let currentGps = { latitud: -17.3720, longitud: -66.1480, ubicacion: "Cochabamba" };
    let isBusy = false;

    // Estado SOS
    let sosHolding = false;
    let sosHoldStart = 0;
    let sosRafId = null;
    let sosTriggeredOnHold = false;
    let countdownInterval = null;

    // Estado Grabación
    let isRecording = false;
    let voiceClickMode = false;
    let voicePointerDownTime = 0;
    let recordStartTime = 0;
    let recordTimerInterval = null;
    let mediaStream = null;
    let audioCtx = null;
    let sourceNode = null;
    let processorNode = null;
    let recordedChunks = [];
    let inputSampleRate = 48000;

    // Estado Seguridad WebSocket & Alarma Crítica
    let securitySocket = null;
    let wsReconnectTimer = null;
    let securityAlerts = [];
    let pushAutoHideTimer = null;

    let criticalAudioCtx = null;
    let criticalChannelUnlocked = false;
    let alarmOscillator = null;
    let alarmGainNode = null;
    let alarmLoopInterval = null;
    let alarmVibrateInterval = null;
    let alarmActive = false;

    // Estado Mapa Táctico GIS (Leaflet)
    const COCHABAMBA_CENTER = [-17.3935, -66.1570];
    const COCHABAMBA_ZOOM = 15;
    let tacticalMap = null;
    const markersByAlertId = new Map();

    function refreshLucideIcons() {
        if (window.lucide && typeof window.lucide.createIcons === "function") {
            window.lucide.createIcons();
        }
    }

    function makeLucideIcon(name, cls = "icon-xs") {
        const icon = document.createElement("i");
        icon.setAttribute("data-lucide", name);
        icon.className = cls;
        return icon;
    }

    function parseGpsOption(val) {
        const parts = val.split(",");
        return {
            latitud: parseFloat(parts[0]),
            longitud: parseFloat(parts[1]),
            ubicacion: parts.slice(2).join(","),
        };
    }

    function updateClock() {
        const now = new Date();
        statusClock.textContent = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    }
    updateClock();
    setInterval(updateClock, 15000);

    // ==================== VALIDACIÓN PERSONALIZADA GLASSMORPHISM ====================

    function clearFieldError(inputEl) {
        inputEl.classList.remove("input-invalid");
        const field = inputEl.closest(".field");
        if (!field) return;
        const existing = field.querySelector(".field-error-glass");
        if (existing) existing.remove();
    }

    function showFieldError(inputEl, message) {
        clearFieldError(inputEl);
        inputEl.classList.add("input-invalid");
        const field = inputEl.closest(".field");
        if (!field) return;

        const errBox = document.createElement("div");
        errBox.className = "field-error-glass";
        errBox.setAttribute("role", "alert");
        errBox.appendChild(makeLucideIcon("alert-circle", "icon-xs"));

        const txt = document.createElement("span");
        txt.textContent = message;
        errBox.appendChild(txt);
        field.appendChild(errBox);
    }

    function clearFormErrors(formEl) {
        formEl.querySelectorAll("input, select").forEach(clearFieldError);
    }

    function validateFieldRules(formEl, rules) {
        clearFormErrors(formEl);
        let allValid = true;
        let firstInvalid = null;

        for (const rule of rules) {
            const el = document.getElementById(rule.id);
            if (!el || el.closest(".hidden")) continue;
            const value = (el.value || "").trim();

            if (!value) {
                showFieldError(el, rule.requiredMsg);
                allValid = false;
                if (!firstInvalid) firstInvalid = el;
                continue;
            }
            if (rule.minLen && value.length < rule.minLen) {
                showFieldError(el, rule.minLenMsg);
                allValid = false;
                if (!firstInvalid) firstInvalid = el;
            }
        }

        if (!allValid) {
            refreshLucideIcons();
            firstInvalid?.focus();
        }
        return allValid;
    }

    document.querySelectorAll(".auth-form input, .auth-form select").forEach((el) => {
        el.addEventListener("input", () => clearFieldError(el));
        el.addEventListener("change", () => clearFieldError(el));
    });

    // ==================== AUTH Y ENRUTAMIENTO ====================

    function showAuthError(msg) {
        authErrorText.textContent = msg;
        authError.classList.toggle("hidden", !msg);
        if (msg) refreshLucideIcons();
    }

    function updateDynamicUbicacionField() {
        const tipo = regVecTipo.value;
        if (tipo === "Universidad / Institución") {
            labelVecUbicacion.textContent = "Facultad / Bloque / Oficina";
            regVecUbicacion.placeholder = "Ej. Facultad de Tecnología - Bloque Nuevo";
        } else if (tipo === "Empresa") {
            labelVecUbicacion.textContent = "Piso / Área / Oficina";
            regVecUbicacion.placeholder = "Ej. Piso 3 - Operaciones";
        } else {
            labelVecUbicacion.textContent = "Nro. de Casa / Bloque / Dpto.";
            regVecUbicacion.placeholder = "Ej. Manzano B - Casa 14";
        }
    }

    regVecTipo.addEventListener("change", updateDynamicUbicacionField);
    updateDynamicUbicacionField();

    function syncAuthForms() {
        showAuthError("");
        clearFormErrors(formRegVecino);
        clearFormErrors(formRegSeguridad);
        clearFormErrors(formLogin);

        authTabs.forEach((tab) => {
            const isActive = tab.dataset.authTab === activeTab;
            tab.classList.toggle("active", isActive);
            tab.setAttribute("aria-selected", String(isActive));
        });
        roleBtns.forEach((btn) => {
            btn.classList.toggle("active", btn.dataset.role === activeRole);
        });

        formRegVecino.classList.toggle("hidden", !(activeTab === "register" && activeRole === "vecino"));
        formRegSeguridad.classList.toggle("hidden", !(activeTab === "register" && activeRole === "seguridad"));
        formLogin.classList.toggle("hidden", activeTab !== "login");

        const isVecinoLogin = activeTab === "login" && activeRole === "vecino";
        loginTelefonoGroup.classList.toggle("hidden", !isVecinoLogin);
        loginTelefonoInput.required = isVecinoLogin;
        refreshLucideIcons();
    }

    authTabs.forEach((tab) => {
        tab.addEventListener("click", () => {
            activeTab = tab.dataset.authTab;
            syncAuthForms();
        });
    });

    roleBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
            activeRole = btn.dataset.role;
            syncAuthForms();
        });
    });

    function enterSession(sesion, isNewlyCreatedOrg = false) {
        currentSession = sesion;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(sesion));
        authView.classList.add("hidden");

        if (sesion.rol === "seguridad") {
            vecinoView.classList.add("hidden");
            seguridadView.classList.remove("hidden");
            setupSecurityConsole(sesion, isNewlyCreatedOrg);
        } else {
            stopCriticalAlarm();
            closeSecuritySocket();
            seguridadView.classList.add("hidden");
            vecinoView.classList.remove("hidden");
            setupVecinoView(sesion);
        }
        refreshLucideIcons();
    }

    function destroyTacticalMap() {
        markersByAlertId.clear();
        if (tacticalMap) {
            tacticalMap.remove();
            tacticalMap = null;
        }
    }

    function logoutSession() {
        stopCriticalAlarm();
        closeSecuritySocket();
        destroyTacticalMap();
        currentSession = null;
        securityAlerts = [];
        localStorage.removeItem(STORAGE_KEY);
        secPushToast.classList.add("hidden");
        resultCard.classList.add("hidden");
        sosAlertBanner.classList.add("hidden");
        vecinoView.classList.add("hidden");
        seguridadView.classList.add("hidden");
        authView.classList.remove("hidden");
        syncAuthForms();
    }

    vecinoLogoutBtn.addEventListener("click", logoutSession);
    secLogoutBtn.addEventListener("click", logoutSession);

    formRegSeguridad.addEventListener("submit", async (e) => {
        e.preventDefault();
        showAuthError("");

        const ok = validateFieldRules(formRegSeguridad, [
            { id: "reg-seg-tipo", requiredMsg: "Selecciona el tipo de entidad." },
            {
                id: "reg-seg-nombre",
                requiredMsg: "Ingresa el nombre de tu organización o condominio.",
                minLen: 2,
                minLenMsg: "El nombre debe tener al menos 2 caracteres.",
            },
        ]);
        if (!ok) return;

        const tipo_entidad = document.getElementById("reg-seg-tipo").value;
        const nombre_entidad = document.getElementById("reg-seg-nombre").value.trim();

        try {
            const resp = await fetch("/api/auth/registro-seguridad", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ tipo_entidad, nombre_entidad }),
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.detail || "No se pudo registrar la organización.");
            formRegSeguridad.reset();
            enterSession(data.sesion, true);
        } catch (err) {
            showAuthError(err.message);
        }
    });

    formRegVecino.addEventListener("submit", async (e) => {
        e.preventDefault();
        showAuthError("");

        const ok = validateFieldRules(formRegVecino, [
            { id: "reg-vec-nombre", requiredMsg: "Ingresa tu nombre." },
            { id: "reg-vec-apellido", requiredMsg: "Ingresa tu apellido." },
            {
                id: "reg-vec-telefono",
                requiredMsg: "Ingresa tu número de teléfono.",
                minLen: 5,
                minLenMsg: "El teléfono debe tener al menos 5 dígitos.",
            },
            { id: "reg-vec-tipo", requiredMsg: "Selecciona el tipo de entidad." },
            { id: "reg-vec-codigo", requiredMsg: "Ingresa el Código Único de tu organización." },
            { id: "reg-vec-ubicacion", requiredMsg: "Indica tu casa, bloque o facultad." },
        ]);
        if (!ok) return;

        const payload = {
            nombre: document.getElementById("reg-vec-nombre").value.trim(),
            apellido: document.getElementById("reg-vec-apellido").value.trim(),
            telefono: document.getElementById("reg-vec-telefono").value.trim(),
            tipo_entidad: regVecTipo.value,
            codigo_unico: document.getElementById("reg-vec-codigo").value.trim().toUpperCase(),
            referencia_ubicacion: regVecUbicacion.value.trim(),
        };

        try {
            const resp = await fetch("/api/auth/registro-vecino", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.detail || "No se pudo completar el registro.");
            formRegVecino.reset();
            updateDynamicUbicacionField();
            enterSession(data.sesion, false);
        } catch (err) {
            showAuthError(err.message);
        }
    });

    formLogin.addEventListener("submit", async (e) => {
        e.preventDefault();
        showAuthError("");

        const rules = [
            { id: "login-codigo", requiredMsg: "Ingresa el Código Único de la organización." },
        ];
        if (activeRole === "vecino") {
            rules.push({
                id: "login-telefono",
                requiredMsg: "Ingresa tu número de teléfono registrado.",
                minLen: 5,
                minLenMsg: "El teléfono debe tener al menos 5 dígitos.",
            });
        }
        if (!validateFieldRules(formLogin, rules)) return;

        const payload = {
            rol: activeRole,
            codigo_unico: document.getElementById("login-codigo").value.trim().toUpperCase(),
            telefono: activeRole === "vecino" ? loginTelefonoInput.value.trim() : null,
        };

        try {
            const resp = await fetch("/api/auth/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.detail || "No se pudo iniciar sesión.");
            formLogin.reset();
            enterSession(data.sesion, false);
        } catch (err) {
            showAuthError(err.message);
        }
    });

    async function bootstrapSession() {
        refreshLucideIcons();
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) {
            syncAuthForms();
            return;
        }
        try {
            const saved = JSON.parse(raw);
            if (!saved?.usuario_id) throw new Error("Sesión incompleta");
            const resp = await fetch(`/api/auth/sesion/${saved.usuario_id}`);
            if (!resp.ok) throw new Error("Sesión expirada");
            const data = await resp.json();
            enterSession(data.sesion, false);
        } catch {
            localStorage.removeItem(STORAGE_KEY);
            syncAuthForms();
        }
    }

    // ==================== VISTA VECINO (LED) ====================

    function buildGpsPresetsForSession(sesion) {
        const nombreEntidad = sesion.nombre_entidad || "Entidad";
        const refInterna = sesion.referencia_ubicacion || "Ubicación interna";

        if (sesion.tipo_entidad === "Universidad / Institución") {
            return [
                {
                    label: "UMSS Central",
                    latitud: -17.3936,
                    longitud: -66.1449,
                    ubicacion: "Campus Central UMSS, Cochabamba",
                },
                {
                    label: "Fac. Tecnología",
                    latitud: -17.3941,
                    longitud: -66.1462,
                    ubicacion: "Facultad de Tecnología UMSS, Cochabamba",
                },
                {
                    label: `Ubicación Registrada (${refInterna})`,
                    latitud: -17.3932,
                    longitud: -66.1455,
                    ubicacion: `${nombreEntidad} — ${refInterna}`,
                },
            ];
        }

        return [
            {
                label: `Ubicación Registrada (${refInterna})`,
                latitud: -17.3720,
                longitud: -66.1480,
                ubicacion: `${nombreEntidad} — ${refInterna}`,
            },
            {
                label: `Portería / Garita Principal - ${nombreEntidad}`,
                latitud: -17.3724,
                longitud: -66.1486,
                ubicacion: `Portería / Garita Principal - ${nombreEntidad}`,
            },
            {
                label: `Sector Central - ${nombreEntidad}`,
                latitud: -17.3717,
                longitud: -66.1476,
                ubicacion: `Sector Central - ${nombreEntidad}`,
            },
            {
                label: `Perímetro Norte - ${nombreEntidad}`,
                latitud: -17.3709,
                longitud: -66.1481,
                ubicacion: `Perímetro Norte - ${nombreEntidad}`,
            },
        ];
    }

    function applySelectedGps(gpsObj) {
        currentGps = gpsObj;
        gpsCoordsDisplay.textContent = `${gpsObj.latitud.toFixed(4)}, ${gpsObj.longitud.toFixed(4)} — ${gpsObj.ubicacion}`;
    }

    function configureGpsForSession(sesion) {
        const presets = buildGpsPresetsForSession(sesion);
        gpsSelect.innerHTML = "";
        presets.forEach((p, idx) => {
            const opt = document.createElement("option");
            opt.value = `${p.latitud},${p.longitud},${p.ubicacion}`;
            opt.textContent = p.label;
            if (idx === 0) opt.selected = true;
            gpsSelect.appendChild(opt);
        });

        if (gpsStatusTitle) {
            gpsStatusTitle.textContent = "GPS ACTIVO • COCHABAMBA";
        }
        applySelectedGps({
            latitud: presets[0].latitud,
            longitud: presets[0].longitud,
            ubicacion: presets[0].ubicacion,
        });

        if ("geolocation" in navigator) {
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    if (!currentSession || currentSession.usuario_id !== sesion.usuario_id) return;
                    const realLabel = `${sesion.nombre_entidad} — ${sesion.referencia_ubicacion || "GPS Real"}`;
                    const realOpt = document.createElement("option");
                    realOpt.value = `${pos.coords.latitude},${pos.coords.longitude},${realLabel}`;
                    realOpt.textContent = `GPS Real (${sesion.referencia_ubicacion || sesion.nombre_entidad})`;
                    gpsSelect.prepend(realOpt);
                    gpsSelect.value = realOpt.value;
                    if (gpsStatusTitle) {
                        gpsStatusTitle.textContent = "GPS REAL ACTIVO • COCHABAMBA";
                    }
                    applySelectedGps({
                        latitud: pos.coords.latitude,
                        longitud: pos.coords.longitude,
                        ubicacion: realLabel,
                    });
                },
                () => {
                    // Sin permiso de geolocalización: mantiene puntos dinámicos de la entidad
                },
                { enableHighAccuracy: true, timeout: 5000, maximumAge: 15000 }
            );
        }
    }

    function setupVecinoView(sesion) {
        vecinoOrgNombre.textContent = `${sesion.tipo_entidad}: ${sesion.nombre_entidad}`;
        vecinoUbicacionInterna.textContent = `Ubicación: ${sesion.referencia_ubicacion || "Sin especificar"}`;
        vecinoOrgCodigo.textContent = sesion.codigo_unico;
        vecinoUserLabel.textContent = `${sesion.nombre} ${sesion.apellido}`.trim().toUpperCase();
        resultCard.classList.add("hidden");
        sosAlertBanner.classList.add("hidden");
        configureGpsForSession(sesion);
    }

    gpsSelect.addEventListener("change", () => {
        applySelectedGps(parseGpsOption(gpsSelect.value));
    });

    function setProcessing(active, label = "Procesando alerta...") {
        isBusy = active;
        processingTitle.textContent = label;
        processingCard.classList.toggle("hidden", !active);
        if (active) {
            processingCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
    }

    function renderResult(data) {
        const color = data.color || "verde";
        resultCard.classList.remove("hidden", "severity-rojo", "severity-amarillo", "severity-verde");
        resultCard.classList.add(`severity-${color}`);

        resultSeverityBadge.classList.remove("badge-rojo", "badge-amarillo", "badge-verde");
        resultSeverityBadge.classList.add(`badge-${color}`);
        resultSeverityBadge.textContent = data.criticidad;

        const fuenteMap = {
            sos_panico: "Botón SOS",
            nota_voz: "Nota de Voz",
            dataset_n10: `Dataset (${data.archivo})`,
        };
        resultSource.textContent = fuenteMap[data.fuente] || "Triaje Automático";

        if (data.fuente === "sos_panico") {
            sosAlertBanner.classList.remove("hidden");
            resultStatusMsg.textContent = data.mensaje_estado;
            resultStatusMsg.classList.remove("hidden");
        } else {
            sosAlertBanner.classList.add("hidden");
            resultStatusMsg.textContent = data.mensaje_estado || "";
            resultStatusMsg.classList.toggle("hidden", !data.mensaje_estado);
        }

        resultTranscript.textContent = data.texto_transcrito
            ? `"${data.texto_transcrito}"`
            : "Sin transcripción disponible.";
        resultLatency.textContent = `${Number(data.latencia_segundos).toFixed(2)} s`;
        resultKeywords.textContent = data.palabras_clave || "—";

        const gps = data.gps || currentGps;
        resultGpsFooter.textContent = `GPS enviado: ${Number(gps.latitud).toFixed(4)}, ${Number(gps.longitud).toFixed(4)} • ${gps.ubicacion}`;
        resultCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
        refreshLucideIcons();
    }

    function renderError(message) {
        sosAlertBanner.classList.add("hidden");
        resultCard.classList.remove("hidden", "severity-rojo", "severity-amarillo", "severity-verde");
        resultCard.classList.add("severity-rojo");
        resultSeverityBadge.classList.remove("badge-rojo", "badge-amarillo", "badge-verde");
        resultSeverityBadge.classList.add("badge-rojo");
        resultSeverityBadge.textContent = "Error";
        resultSource.textContent = "Sistema";
        resultStatusMsg.classList.add("hidden");
        resultTranscript.textContent = message;
        resultLatency.textContent = "—";
        resultKeywords.textContent = "Verifica el audio o sesión";
        resultGpsFooter.textContent = `GPS activo: ${currentGps.latitud.toFixed(4)}, ${currentGps.longitud.toFixed(4)}`;
    }

    // Botón SOS SafeNow
    function resetSosVisual() {
        sosHolding = false;
        sosButton.classList.remove("holding");
        sosProgressBar.style.strokeDashoffset = String(CIRCLE_CIRCUMFERENCE);
        sosSublabel.textContent = "Mantén 2s o toca (3s)";
        if (sosRafId) {
            cancelAnimationFrame(sosRafId);
            sosRafId = null;
        }
    }

    function tickSosHold(now) {
        if (!sosHolding) return;
        const elapsed = now - sosHoldStart;
        const progress = Math.min(elapsed / HOLD_SOS_MS, 1);
        sosProgressBar.style.strokeDashoffset = String(CIRCLE_CIRCUMFERENCE * (1 - progress));
        const remaining = Math.max(0, (HOLD_SOS_MS - elapsed) / 1000).toFixed(1);
        sosSublabel.textContent = `Enviando en ${remaining}s...`;

        if (progress >= 1) {
            sosTriggeredOnHold = true;
            resetSosVisual();
            triggerSos("hold_2s");
            return;
        }
        sosRafId = requestAnimationFrame(tickSosHold);
    }

    function openCancelableCountdown() {
        if (isBusy) return;
        let sec = COUNTDOWN_SECONDS;
        countdownNumber.textContent = String(sec);
        countdownOverlay.classList.remove("hidden");

        clearInterval(countdownInterval);
        countdownInterval = setInterval(() => {
            sec -= 1;
            if (sec <= 0) {
                clearInterval(countdownInterval);
                countdownOverlay.classList.add("hidden");
                triggerSos("countdown_3s");
            } else {
                countdownNumber.textContent = String(sec);
            }
        }, 1000);
    }

    countdownCancelBtn.addEventListener("click", () => {
        clearInterval(countdownInterval);
        countdownOverlay.classList.add("hidden");
        sosSublabel.textContent = "Alerta cancelada";
        setTimeout(() => {
            if (!sosHolding) sosSublabel.textContent = "Mantén 2s o toca (3s)";
        }, 1400);
    });

    async function triggerSos(modo) {
        if (isBusy || !currentSession) return;
        const tClientStart = performance.now();
        setProcessing(true, "Enviando Alerta SOS de Criticidad Alta...");
        try {
            const resp = await fetch("/alerta-sos", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    usuario_id: currentSession.usuario_id,
                    organizacion_id: currentSession.organizacion_id,
                    ...currentGps,
                    modo,
                }),
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.detail || "No se pudo enviar la alerta SOS.");
            const clientLatency = (performance.now() - tClientStart) / 1000;
            data.latencia_segundos = Math.max(Number(data.latencia_segundos || 0), Number(clientLatency.toFixed(2)));
            renderResult(data);
        } catch (err) {
            renderError(err.message);
        } finally {
            setProcessing(false);
        }
    }

    sosButton.addEventListener("pointerdown", (e) => {
        if (isBusy || e.button > 0) return;
        e.preventDefault();
        sosTriggeredOnHold = false;
        sosHolding = true;
        sosHoldStart = performance.now();
        sosButton.classList.add("holding");
        sosButton.setPointerCapture(e.pointerId);
        sosRafId = requestAnimationFrame(tickSosHold);
    });

    function handleSosRelease() {
        if (!sosHolding) return;
        const elapsed = performance.now() - sosHoldStart;
        const alreadyTriggered = sosTriggeredOnHold;
        resetSosVisual();
        if (!alreadyTriggered && elapsed < 350) {
            openCancelableCountdown();
        }
    }

    sosButton.addEventListener("pointerup", handleSosRelease);
    sosButton.addEventListener("pointercancel", resetSosVisual);

    // Grabación de Nota de Voz -> WAV 16 kHz en RAM
    function downsampleBuffer(buffer, sampleRate, outRate) {
        if (outRate === sampleRate) return buffer;
        const ratio = sampleRate / outRate;
        const newLength = Math.round(buffer.length / ratio);
        const result = new Float32Array(newLength);
        let offsetResult = 0;
        let offsetBuffer = 0;
        while (offsetResult < result.length) {
            const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
            let accum = 0;
            let count = 0;
            for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
                accum += buffer[i];
                count++;
            }
            result[offsetResult] = count > 0 ? accum / count : 0;
            offsetResult++;
            offsetBuffer = nextOffsetBuffer;
        }
        return result;
    }

    function encodeWav16k(chunks, originalRate) {
        let totalLen = 0;
        for (const chunk of chunks) totalLen += chunk.length;
        const merged = new Float32Array(totalLen);
        let offset = 0;
        for (const chunk of chunks) {
            merged.set(chunk, offset);
            offset += chunk.length;
        }

        const samples = downsampleBuffer(merged, originalRate, 16000);
        const buffer = new ArrayBuffer(44 + samples.length * 2);
        const view = new DataView(buffer);

        const writeStr = (pos, str) => {
            for (let i = 0; i < str.length; i++) view.setUint8(pos + i, str.charCodeAt(i));
        };

        writeStr(0, "RIFF");
        view.setUint32(4, 36 + samples.length * 2, true);
        writeStr(8, "WAVE");
        writeStr(12, "fmt ");
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, 1, true);
        view.setUint32(24, 16000, true);
        view.setUint32(28, 32000, true);
        view.setUint16(32, 2, true);
        view.setUint16(34, 16, true);
        writeStr(36, "data");
        view.setUint32(40, samples.length * 2, true);

        let idx = 44;
        for (let i = 0; i < samples.length; i++) {
            const s = Math.max(-1, Math.min(1, samples[i]));
            view.setInt16(idx, s < 0 ? s * 0x8000 : s * 0x7fff, true);
            idx += 2;
        }
        return new Blob([view], { type: "audio/wav" });
    }

    function cleanupAudioNodes() {
        clearInterval(recordTimerInterval);
        if (processorNode) {
            processorNode.disconnect();
            processorNode.onaudioprocess = null;
            processorNode = null;
        }
        if (sourceNode) {
            sourceNode.disconnect();
            sourceNode = null;
        }
        if (mediaStream) {
            mediaStream.getTracks().forEach((t) => t.stop());
            mediaStream = null;
        }
        if (audioCtx) {
            audioCtx.close().catch(() => {});
            audioCtx = null;
        }
    }

    function setVoiceUiRecording(active) {
        voiceButton.classList.toggle("recording", active);
        recordingMeter.classList.toggle("hidden", !active);
        if (active) {
            voiceTitle.textContent = "Grabando Nota de Voz...";
            voiceSubtitle.textContent = voiceClickMode
                ? "Toca nuevamente para enviar (máx 8s)"
                : "Suelta para enviar (3–8 s)";
        } else {
            voiceTitle.textContent = "Enviar Nota de Voz";
            voiceSubtitle.textContent = "Mantén presionado o toca (3–8 s)";
            recordingBar.style.width = "0%";
        }
    }

    async function startRecording() {
        if (isRecording || isBusy) return;
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            renderError("Tu navegador no soporta captura de micrófono. Usa el enlace inferior para subir un audio.");
            return;
        }

        try {
            mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            audioCtx = new AudioCtx();
            inputSampleRate = audioCtx.sampleRate;
            recordedChunks = [];

            sourceNode = audioCtx.createMediaStreamSource(mediaStream);
            processorNode = audioCtx.createScriptProcessor(4096, 1, 1);
            processorNode.onaudioprocess = (ev) => {
                if (!isRecording) return;
                recordedChunks.push(new Float32Array(ev.inputBuffer.getChannelData(0)));
            };
            sourceNode.connect(processorNode);
            processorNode.connect(audioCtx.destination);

            isRecording = true;
            recordStartTime = performance.now();
            setVoiceUiRecording(true);

            recordTimerInterval = setInterval(() => {
                const elapsedMs = performance.now() - recordStartTime;
                const elapsedSec = Math.min(elapsedMs / 1000, MAX_VOICE_MS / 1000);
                const pct = Math.min((elapsedMs / MAX_VOICE_MS) * 100, 100);
                recordingTimer.textContent = `Grabando: ${elapsedSec.toFixed(1)} s / 8.0 s`;
                recordingBar.style.width = `${pct}%`;

                if (elapsedMs >= MAX_VOICE_MS) {
                    stopAndSendRecording();
                }
            }, 80);
        } catch {
            cleanupAudioNodes();
            isRecording = false;
            voiceClickMode = false;
            setVoiceUiRecording(false);
            renderError("Permiso de micrófono denegado o no disponible. Usa el selector de Dataset N=10 o sube un archivo.");
        }
    }

    async function stopAndSendRecording() {
        if (!isRecording) return;
        const durationMs = performance.now() - recordStartTime;
        isRecording = false;
        voiceClickMode = false;

        const chunksCopy = recordedChunks.slice();
        const rateCopy = inputSampleRate;
        cleanupAudioNodes();
        setVoiceUiRecording(false);

        if (durationMs < 350 || chunksCopy.length === 0) {
            renderError("La grabación fue demasiado corta. Mantén presionado o toca para grabar de 3 a 8 segundos.");
            return;
        }

        const wavBlob = encodeWav16k(chunksCopy, rateCopy);
        await uploadVoiceBlob(wavBlob, "nota_voz_microfono.wav");
    }

    async function uploadVoiceBlob(blobOrFile, filename) {
        if (isBusy || !currentSession) return;
        setProcessing(true, "Analizando nota de voz...");
        try {
            const formData = new FormData();
            formData.append("file", blobOrFile, filename);
            formData.append("usuario_id", String(currentSession.usuario_id));
            formData.append("organizacion_id", String(currentSession.organizacion_id));
            formData.append("latitud", String(currentGps.latitud));
            formData.append("longitud", String(currentGps.longitud));
            formData.append("ubicacion", currentGps.ubicacion);

            const resp = await fetch("/procesar-audio", {
                method: "POST",
                body: formData,
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.detail || "Error al procesar la nota de voz.");
            renderResult(data);
        } catch (err) {
            renderError(err.message);
        } finally {
            setProcessing(false);
        }
    }

    voiceButton.addEventListener("pointerdown", async (e) => {
        if (isBusy || e.button > 0) return;
        e.preventDefault();

        if (isRecording && voiceClickMode) {
            await stopAndSendRecording();
            return;
        }

        voicePointerDownTime = performance.now();
        voiceClickMode = false;
        await startRecording();
    });

    voiceButton.addEventListener("pointerup", async () => {
        if (!isRecording) return;
        const heldMs = performance.now() - voicePointerDownTime;
        if (heldMs < 400) {
            voiceClickMode = true;
            setVoiceUiRecording(true);
        } else {
            await stopAndSendRecording();
        }
    });

    audioFileInput.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        await uploadVoiceBlob(file, file.name);
        audioFileInput.value = "";
    });

    // Panel Dataset N=10
    drawerToggle.addEventListener("click", () => {
        const isOpen = datasetDrawer.classList.toggle("open");
        drawerToggle.setAttribute("aria-expanded", String(isOpen));
    });

    document.querySelectorAll(".dataset-run-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
            if (isBusy || !currentSession) return;
            const archivo = btn.dataset.archivo;
            datasetDrawer.classList.remove("open");
            drawerToggle.setAttribute("aria-expanded", "false");

            setProcessing(true, `Procesando ${archivo}...`);
            try {
                const resp = await fetch("/procesar-dataset", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        usuario_id: currentSession.usuario_id,
                        organizacion_id: currentSession.organizacion_id,
                        archivo,
                        ...currentGps,
                    }),
                });
                const data = await resp.json();
                if (!resp.ok) throw new Error(data.detail || "Error al procesar audio del dataset.");
                renderResult(data);
            } catch (err) {
                renderError(err.message);
            } finally {
                setProcessing(false);
                phoneScreen.scrollTo({ top: phoneScreen.scrollHeight, behavior: "smooth" });
            }
        });
    });

    document.querySelectorAll(".dataset-play-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const archivo = btn.dataset.play;
            datasetAudioPlayer.src = `/audios/${encodeURIComponent(archivo)}`;
            datasetAudioPlayer.play().catch(() => {});
        });
    });

    // ==================== ALARMA CRÍTICA INSTANTÁNEA (SAFENOW) ====================

    function ensureCriticalAudioContext() {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        if (!criticalAudioCtx || criticalAudioCtx.state === "closed") {
            criticalAudioCtx = new AudioCtx();
        }
        if (criticalAudioCtx.state === "suspended") {
            criticalAudioCtx.resume().catch(() => {});
        }
        return criticalAudioCtx;
    }

    function updateCriticalChannelButtonUI() {
        secActivateChannelBtn.classList.toggle("active", criticalChannelUnlocked);
        const existingIcon = secActivateChannelBtn.querySelector("svg, i");
        const targetIconName = criticalChannelUnlocked ? "shield-check" : "volume-2";
        if (existingIcon) {
            const replacement = makeLucideIcon(targetIconName, "icon-xs");
            existingIcon.replaceWith(replacement);
        }
        secChannelBtnText.textContent = criticalChannelUnlocked
            ? "Canal Crítico Activo — Anulación de Silencio Lista"
            : "Activar Canal de Alarma Crítica";
        refreshLucideIcons();
    }

    secActivateChannelBtn.addEventListener("click", async () => {
        const ctx = ensureCriticalAudioContext();
        criticalChannelUnlocked = true;
        updateCriticalChannelButtonUI();

        if ("Notification" in window && Notification.permission === "default") {
            try {
                await Notification.requestPermission();
            } catch {
                // Permiso omitido
            }
        }

        // Pulso breve de confirmación de canal crítico desbloqueado
        if (ctx) {
            try {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = "sine";
                osc.frequency.setValueAtTime(880, ctx.currentTime);
                gain.gain.setValueAtTime(0.08, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start();
                osc.stop(ctx.currentTime + 0.17);
            } catch {
                // Ignorar error de audio
            }
        }
    });

    function triggerSystemNotification(alerta) {
        if (!("Notification" in window) || Notification.permission !== "granted") return;
        try {
            new Notification(`${alerta.criticidad} — ${alerta.nombre_entidad}`, {
                body: `${alerta.reportante_nombre} (${alerta.referencia_ubicacion}): "${alerta.transcripcion}"`,
                requireInteraction: true,
                tag: `alerta-critica-${alerta.id}`,
            });
        } catch {
            // Entorno sin soporte de Notification constructor
        }
    }

    function startCriticalSirenAudio() {
        const ctx = ensureCriticalAudioContext();
        if (!ctx) return;

        stopCriticalSirenAudio();
        try {
            alarmGainNode = ctx.createGain();
            alarmGainNode.gain.setValueAtTime(1.0, ctx.currentTime);
            alarmGainNode.connect(ctx.destination);

            alarmOscillator = ctx.createOscillator();
            alarmOscillator.type = "sawtooth";
            alarmOscillator.frequency.setValueAtTime(980, ctx.currentTime);
            alarmOscillator.connect(alarmGainNode);
            alarmOscillator.start();

            let highTone = false;
            alarmLoopInterval = setInterval(() => {
                if (!alarmOscillator || !criticalAudioCtx) return;
                highTone = !highTone;
                const freq = highTone ? 1360 : 940;
                alarmOscillator.frequency.setValueAtTime(freq, criticalAudioCtx.currentTime);
            }, 260);
        } catch {
            // Navegador aún bloqueó reproducción si el guardia no interactuó antes
        }
    }

    function stopCriticalSirenAudio() {
        clearInterval(alarmLoopInterval);
        alarmLoopInterval = null;
        if (alarmOscillator) {
            try {
                alarmOscillator.stop();
                alarmOscillator.disconnect();
            } catch {
                // Ya detenido
            }
            alarmOscillator = null;
        }
        if (alarmGainNode) {
            try {
                alarmGainNode.disconnect();
            } catch {
                // Ya desconectado
            }
            alarmGainNode = null;
        }
    }

    function startCriticalAlarm(alerta) {
        alarmActive = true;
        criticalAlarmDetail.textContent = `${alerta.criticidad} • ${alerta.reportante_nombre} (${alerta.referencia_ubicacion}) — "${alerta.transcripcion}"`;
        secCriticalAlarmBanner.classList.remove("hidden");

        startCriticalSirenAudio();

        if ("vibrate" in navigator) {
            navigator.vibrate([500, 200, 500, 200, 800]);
            clearInterval(alarmVibrateInterval);
            alarmVibrateInterval = setInterval(() => {
                if (alarmActive && "vibrate" in navigator) {
                    navigator.vibrate([500, 200, 500, 200, 800]);
                }
            }, 2600);
        }

        triggerSystemNotification(alerta);
        refreshLucideIcons();
    }

    function stopCriticalAlarm() {
        alarmActive = false;
        stopCriticalSirenAudio();
        clearInterval(alarmVibrateInterval);
        alarmVibrateInterval = null;
        if ("vibrate" in navigator) {
            navigator.vibrate(0);
        }
        secCriticalAlarmBanner.classList.add("hidden");
    }

    silenceAlarmBtn.addEventListener("click", stopCriticalAlarm);

    // ==================== MAPA TÁCTICO GIS (LEAFLET + OSM) ====================

    function initTacticalMap() {
        if (!window.L || !secMapEl) return;
        if (!tacticalMap) {
            tacticalMap = window.L.map(secMapEl, {
                center: COCHABAMBA_CENTER,
                zoom: COCHABAMBA_ZOOM,
                zoomControl: true,
            });
            window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
                attribution: "&copy; OpenStreetMap",
                maxZoom: 19,
            }).addTo(tacticalMap);
            tacticalMap.on("popupopen", refreshLucideIcons);
        }
        setTimeout(() => {
            tacticalMap?.invalidateSize();
        }, 120);
    }

    function createGisDivIcon(alerta) {
        const cls = alerta.nivel_prioridad === 1
            ? "gis-pin-alta"
            : alerta.nivel_prioridad === 2
                ? "gis-pin-media"
                : "gis-pin-baja";
        const pulse = alerta.nivel_prioridad === 1 ? '<span class="gis-pulse-wave"></span>' : "";
        return window.L.divIcon({
            className: "gis-marker-shell",
            html: `<div class="gis-pin ${cls}">${pulse}<span class="gis-pin-core"></span></div>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12],
            popupAnchor: [0, -14],
        });
    }

    function buildGisPopupElement(alerta) {
        const wrap = document.createElement("div");
        wrap.className = "gis-popup-body";

        const top = document.createElement("div");
        top.className = "gis-popup-top";

        const sev = document.createElement("span");
        sev.className = `severity-badge badge-${alerta.color}`;
        sev.textContent = alerta.criticidad;

        const estadoActual = alerta.estado_atencion || "Pendiente";
        const estadoMeta = getEstadoMeta(estadoActual);
        const stBadge = document.createElement("span");
        stBadge.className = `status-badge status-${estadoMeta.cls}`;
        stBadge.appendChild(makeLucideIcon(estadoMeta.icon, "icon-xs"));
        stBadge.appendChild(document.createTextNode(estadoActual));

        top.append(sev, stBadge);

        const rep = document.createElement("div");
        rep.className = "gis-popup-reporter";
        rep.appendChild(makeLucideIcon("user", "icon-xs"));
        rep.appendChild(document.createTextNode(`${alerta.reportante_nombre} • ${alerta.referencia_ubicacion}`));

        const txt = document.createElement("p");
        txt.className = "gis-popup-transcript";
        txt.textContent = `"${alerta.transcripcion}"`;

        const footer = document.createElement("div");
        footer.className = "gis-popup-footer";

        const timeWrap = document.createElement("span");
        timeWrap.className = "sec-info-chip";
        timeWrap.appendChild(makeLucideIcon("clock", "icon-xs"));
        timeWrap.appendChild(document.createTextNode(alerta.fecha_hora));

        const gmaps = document.createElement("a");
        gmaps.className = "gis-popup-gmaps";
        gmaps.target = "_blank";
        gmaps.rel = "noopener noreferrer";
        gmaps.href = `https://www.google.com/maps?q=${alerta.latitud},${alerta.longitud}`;
        gmaps.appendChild(makeLucideIcon("navigation", "icon-xs"));
        gmaps.appendChild(document.createTextNode("Google Maps"));

        footer.append(timeWrap, gmaps);
        wrap.append(top, rep, txt, footer);
        return wrap;
    }

    function syncMapMarkers() {
        if (!tacticalMap || !window.L) return;

        const activeAlerts = securityAlerts.filter((a) => {
            const st = a.estado_atencion || "Pendiente";
            return st === "Pendiente" || st === "En camino";
        });

        const activeIds = new Set(activeAlerts.map((a) => a.id));

        // Eliminar marcadores que pasaron a Atendido o ya no están
        for (const [alertaId, marker] of markersByAlertId.entries()) {
            if (!activeIds.has(alertaId)) {
                tacticalMap.removeLayer(marker);
                markersByAlertId.delete(alertaId);
            }
        }

        // Crear o actualizar marcadores activos
        activeAlerts.forEach((alerta) => {
            const coords = [Number(alerta.latitud), Number(alerta.longitud)];
            const existing = markersByAlertId.get(alerta.id);
            if (existing) {
                existing.setLatLng(coords);
                existing.setIcon(createGisDivIcon(alerta));
                existing.setPopupContent(buildGisPopupElement(alerta));
            } else {
                const marker = window.L.marker(coords, {
                    icon: createGisDivIcon(alerta),
                    zIndexOffset: alerta.nivel_prioridad === 1 ? 500 : alerta.nivel_prioridad === 2 ? 200 : 0,
                }).addTo(tacticalMap);
                marker.bindPopup(buildGisPopupElement(alerta), { className: "gis-dark-popup" });
                markersByAlertId.set(alerta.id, marker);
            }
        });

        secMapSubtitle.textContent = `${activeAlerts.length} incidente(s) activo(s) (Pendiente / En camino) — Cochabamba`;
    }

    function focusAlertOnMap(alerta) {
        if (!tacticalMap) return;
        const coords = [Number(alerta.latitud), Number(alerta.longitud)];
        tacticalMap.flyTo(coords, 17, { duration: 0.85 });
        const marker = markersByAlertId.get(alerta.id);
        if (marker) {
            setTimeout(() => {
                marker.openPopup();
            }, 300);
        }
    }

    secMapCenterBtn?.addEventListener("click", () => {
        tacticalMap?.flyTo(COCHABAMBA_CENTER, COCHABAMBA_ZOOM, { duration: 0.7 });
    });

    exportExcelBtn?.addEventListener("click", async () => {
        if (!currentSession?.codigo_unico) return;
        exportExcelBtn.disabled = true;
        exportExcelText.textContent = "Generando Excel...";
        try {
            const codigo = encodeURIComponent(currentSession.codigo_unico);
            const resp = await fetch(`/api/organizaciones/${codigo}/exportar-excel`);
            if (!resp.ok) throw new Error("No se pudo exportar el reporte.");
            const blob = await resp.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `reporte_alertas_${currentSession.codigo_unico}.xlsx`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        } catch (err) {
            console.error(err);
        } finally {
            exportExcelBtn.disabled = false;
            exportExcelText.textContent = "Exportar a Excel";
        }
    });

    // ==================== CONSOLA DE PERSONAL DE SEGURIDAD ====================

    copyCodeBtn.addEventListener("click", async () => {
        if (!currentSession?.codigo_unico) return;
        try {
            await navigator.clipboard.writeText(currentSession.codigo_unico);
            copyCodeText.textContent = "Copiado";
            setTimeout(() => {
                copyCodeText.textContent = "Copiar Código";
            }, 1500);
        } catch {
            copyCodeText.textContent = currentSession.codigo_unico;
        }
    });

    secBannerClose.addEventListener("click", () => {
        secWelcomeBanner.classList.add("hidden");
    });

    pushCloseBtn.addEventListener("click", () => {
        secPushToast.classList.add("hidden");
    });

    function sortAlertsStrictly(alerts) {
        return [...alerts].sort((a, b) => {
            if (a.nivel_prioridad !== b.nivel_prioridad) {
                return a.nivel_prioridad - b.nivel_prioridad;
            }
            return b.id - a.id;
        });
    }

    function getEstadoMeta(estado) {
        return ESTADOS_ATENCION.find((e) => e.valor === estado) || ESTADOS_ATENCION[0];
    }

    async function updateAlertStatus(alertaId, nuevoEstado) {
        try {
            const resp = await fetch(`/api/alertas/${alertaId}/estado`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ estado_atencion: nuevoEstado }),
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.detail || "Error al actualizar estado.");
            upsertAlertAndRender(data.alerta);
        } catch (err) {
            console.error(err);
        }
    }

    function upsertAlertAndRender(alerta) {
        const idx = securityAlerts.findIndex((item) => item.id === alerta.id);
        if (idx >= 0) {
            securityAlerts[idx] = alerta;
        } else {
            securityAlerts.push(alerta);
        }
        renderSecurityQueue();
    }

    function renderSecurityQueue() {
        securityAlerts = sortAlertsStrictly(securityAlerts);

        const alta = securityAlerts.filter((a) => a.nivel_prioridad === 1).length;
        const media = securityAlerts.filter((a) => a.nivel_prioridad === 2).length;
        const baja = securityAlerts.filter((a) => a.nivel_prioridad === 3).length;

        countAlta.textContent = String(alta);
        countMedia.textContent = String(media);
        countBaja.textContent = String(baja);

        secEmptyState.classList.toggle("hidden", securityAlerts.length > 0);
        secAlertList.innerHTML = "";

        securityAlerts.forEach((alerta) => {
            const card = document.createElement("article");
            card.className = `sec-alert-card severity-${alerta.color}`;

            const top = document.createElement("div");
            top.className = "sec-card-top";

            const badgesWrap = document.createElement("div");
            badgesWrap.className = "sec-card-badges";

            const sevBadge = document.createElement("span");
            sevBadge.className = `severity-badge badge-${alerta.color}`;
            sevBadge.textContent = alerta.criticidad;

            const estadoActual = alerta.estado_atencion || "Pendiente";
            const estadoMeta = getEstadoMeta(estadoActual);
            const statusBadge = document.createElement("span");
            statusBadge.className = `status-badge status-${estadoMeta.cls}`;
            statusBadge.appendChild(makeLucideIcon(estadoMeta.icon, "icon-xs"));
            const statusText = document.createElement("span");
            statusText.textContent = estadoActual;
            statusBadge.appendChild(statusText);

            badgesWrap.append(sevBadge, statusBadge);

            const meta = document.createElement("span");
            meta.className = "sec-card-meta";
            meta.textContent = `${alerta.fecha_hora} • TMR: ${Number(alerta.tiempo_computo).toFixed(2)} s`;

            top.append(badgesWrap, meta);

            const transcript = document.createElement("p");
            transcript.className = "sec-card-transcript";
            transcript.textContent = `"${alerta.transcripcion}"`;

            const details = document.createElement("div");
            details.className = "sec-card-details";

            const reporter = document.createElement("div");
            reporter.className = "sec-reporter-info";

            const chipNombre = document.createElement("span");
            chipNombre.className = "sec-info-chip";
            chipNombre.appendChild(makeLucideIcon("user", "icon-xs"));
            chipNombre.appendChild(document.createTextNode(alerta.reportante_nombre));

            const chipTel = document.createElement("span");
            chipTel.className = "sec-info-chip";
            chipTel.appendChild(makeLucideIcon("phone", "icon-xs"));
            chipTel.appendChild(document.createTextNode(alerta.reportante_telefono));

            const chipCasa = document.createElement("span");
            chipCasa.className = "sec-info-chip";
            chipCasa.appendChild(makeLucideIcon("map-pin", "icon-xs"));
            chipCasa.appendChild(document.createTextNode(alerta.referencia_ubicacion));

            reporter.append(chipNombre, chipTel, chipCasa);

            const gpsLink = document.createElement("a");
            gpsLink.className = "sec-gps-link";
            gpsLink.target = "_blank";
            gpsLink.rel = "noopener noreferrer";
            gpsLink.href = `https://www.google.com/maps?q=${alerta.latitud},${alerta.longitud}`;
            gpsLink.appendChild(makeLucideIcon("navigation", "icon-xs"));
            gpsLink.appendChild(
                document.createTextNode(
                    `${Number(alerta.latitud).toFixed(4)}, ${Number(alerta.longitud).toFixed(4)} (${alerta.referencia_gps}) — Google Maps`
                )
            );

            details.append(reporter, gpsLink);

            // Botones rápidos para cambiar Estado de Atención
            const statusActions = document.createElement("div");
            statusActions.className = "sec-status-actions";

            const statusLabel = document.createElement("span");
            statusLabel.className = "sec-status-label";
            statusLabel.textContent = "Estado de atención:";

            const buttonsGroup = document.createElement("div");
            buttonsGroup.className = "sec-status-buttons";

            ESTADOS_ATENCION.forEach((st) => {
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "status-action-btn";
                if (st.valor === estadoActual) {
                    btn.classList.add(`active-${st.cls}`);
                }
                btn.appendChild(makeLucideIcon(st.icon, "icon-xs"));
                btn.appendChild(document.createTextNode(st.valor));
                btn.addEventListener("click", () => {
                    if (st.valor !== estadoActual) {
                        updateAlertStatus(alerta.id, st.valor);
                    }
                });
                buttonsGroup.appendChild(btn);
            });

            statusActions.append(statusLabel, buttonsGroup);
            card.append(top, transcript, details, statusActions);

            card.addEventListener("click", (ev) => {
                if (ev.target.closest("button, a")) return;
                focusAlertOnMap(alerta);
                secMapEl?.scrollIntoView({ behavior: "smooth", block: "nearest" });
            });

            secAlertList.appendChild(card);
        });

        syncMapMarkers();
        refreshLucideIcons();
    }

    function showPushNotification(alerta) {
        secPushToast.classList.remove("hidden", "push-rojo", "push-amarillo", "push-verde");
        secPushToast.classList.add(`push-${alerta.color}`);

        pushSeverityBadge.classList.remove("badge-rojo", "badge-amarillo", "badge-verde");
        pushSeverityBadge.classList.add(`badge-${alerta.color}`);
        pushSeverityBadge.textContent = alerta.criticidad;

        pushTranscript.textContent = `"${alerta.transcripcion}"`;
        pushReporter.textContent = `${alerta.reportante_nombre} (${alerta.reportante_telefono}) • ${alerta.referencia_ubicacion}`;
        pushGps.textContent = `GPS: ${Number(alerta.latitud).toFixed(4)}, ${Number(alerta.longitud).toFixed(4)} — ${alerta.referencia_gps}`;

        clearTimeout(pushAutoHideTimer);
        pushAutoHideTimer = setTimeout(() => {
            secPushToast.classList.add("hidden");
        }, 10000);
        refreshLucideIcons();
    }

    function setWsStatus(connected) {
        wsStatusPill.classList.toggle("disconnected", !connected);
        wsStatusText.textContent = connected ? "EN VIVO • WebSocket" : "Reconectando...";
    }

    function closeSecuritySocket() {
        clearTimeout(wsReconnectTimer);
        if (securitySocket) {
            securitySocket.onclose = null;
            securitySocket.close();
            securitySocket = null;
        }
    }

    function connectSecurityWebSocket(codigoUnico) {
        closeSecuritySocket();
        const proto = window.location.protocol === "https:" ? "wss" : "ws";
        const wsUrl = `${proto}://${window.location.host}/ws/seguridad/${encodeURIComponent(codigoUnico)}`;
        setWsStatus(false);

        securitySocket = new WebSocket(wsUrl);
        securitySocket.onopen = () => {
            setWsStatus(true);
        };

        securitySocket.onmessage = (event) => {
            const payload = JSON.parse(event.data);
            if (payload.tipo === "snapshot") {
                securityAlerts = payload.alertas || [];
                renderSecurityQueue();
            } else if (payload.tipo === "nueva_alerta" && payload.alerta) {
                upsertAlertAndRender(payload.alerta);
                focusAlertOnMap(payload.alerta);
                showPushNotification(payload.alerta);
                startCriticalAlarm(payload.alerta);
            } else if (payload.tipo === "estado_actualizado" && payload.alerta) {
                upsertAlertAndRender(payload.alerta);
            }
        };

        securitySocket.onclose = () => {
            setWsStatus(false);
            if (currentSession?.rol === "seguridad") {
                wsReconnectTimer = setTimeout(() => connectSecurityWebSocket(codigoUnico), 2500);
            }
        };
    }

    function setupSecurityConsole(sesion, isNewlyCreatedOrg) {
        secTipoEntidad.textContent = sesion.tipo_entidad;
        secNombreEntidad.textContent = sesion.nombre_entidad;
        secCodigoUnico.textContent = sesion.codigo_unico;
        emptyOrgCode.textContent = sesion.codigo_unico;
        updateCriticalChannelButtonUI();

        if (isNewlyCreatedOrg) {
            secBannerCode.textContent = sesion.codigo_unico;
            secWelcomeBanner.classList.remove("hidden");
        } else {
            secWelcomeBanner.classList.add("hidden");
        }

        initTacticalMap();
        connectSecurityWebSocket(sesion.codigo_unico);
    }

    bootstrapSession();
})();
